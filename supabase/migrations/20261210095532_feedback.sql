-- Zgłoszenia uwag, błędów i pomysłów od użytkowników (jak w Domowniku).
-- Każdy widzi swoje zgłoszenia ze statusem i odpowiedzią; autor aplikacji (konta z private.admins,
-- wpisane poza migracją) widzi wszystkie i odpowiada.

create table private.admins (user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on private.admins from public, anon, authenticated;

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('blad', 'pomysl', 'inne')),
  body text not null check (char_length(btrim(body)) between 3 and 2000),
  diag jsonb check (diag is null or (jsonb_typeof(diag) = 'object' and pg_column_size(diag) <= 4000)),
  status text not null default 'nowe' check (status in ('nowe', 'przyjete', 'zrobione', 'odrzucone')),
  reply text check (reply is null or char_length(reply) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.feedback (user_id, created_at desc);
create index on public.feedback (created_at desc) where status = 'nowe';
alter table public.feedback enable row level security;
create policy own_select on public.feedback for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on public.feedback for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on public.feedback from anon, authenticated;
grant select (id, kind, body, status, reply, created_at, updated_at) on public.feedback to authenticated;
grant insert (kind, body, diag) on public.feedback to authenticated;

-- najwyżej 20 zgłoszeń dziennie na osobę
create function private.feedback_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback f where f.user_id = new.user_id and f.created_at > now() - interval '1 day') >= 20 then
    raise exception 'Za dużo zgłoszeń na dziś';
  end if;
  return new;
end $$;
create trigger feedback_cap before insert on public.feedback for each row execute function private.feedback_cap();

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins a where a.user_id = (select auth.uid()))
$$;

-- wszystkie zgłoszenia (tylko autor aplikacji), z imieniem zgłaszającego
create function public.feedback_all() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Brak uprawnień' using errcode = '42501'; end if;
  return coalesce((select json_agg(x order by x.created_at desc) from (
    select f.id, f.kind, f.body, f.diag, f.status, f.reply, f.created_at, f.updated_at, p.display_name as author
    from public.feedback f left join public.profiles p on p.id = f.user_id
    order by f.created_at desc limit 300) x), '[]'::json);
end $$;

-- status i odpowiedź (tylko autor aplikacji)
create function public.feedback_answer(p_id uuid, p_status text, p_reply text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Brak uprawnień' using errcode = '42501'; end if;
  update public.feedback set status = p_status, reply = nullif(btrim(coalesce(p_reply, '')), ''), updated_at = now() where id = p_id;
end $$;

revoke execute on function public.is_admin(), public.feedback_all(), public.feedback_answer(uuid, text, text) from public, anon;
grant execute on function public.is_admin(), public.feedback_all(), public.feedback_answer(uuid, text, text) to authenticated;
