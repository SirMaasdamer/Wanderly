-- Zaproszenia po adresie e-mail: osoba z tym adresem widzi zaproszenie na swoim koncie i może dołączyć albo odrzucić.
-- Maili nie wysyłamy; zaproszenie czeka w aplikacji (także na konto założone później).

create table public.trip_email_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (trip_id, email)
);
create index on public.trip_email_invites (email);
alter table public.trip_email_invites enable row level security;
revoke all on public.trip_email_invites from anon, authenticated;
grant select, delete on public.trip_email_invites to authenticated;
-- uczestnicy widzą i mogą anulować zaproszenia do swojego wyjazdu
create policy email_inv_trip_select on public.trip_email_invites for select to authenticated using (private.is_member(trip_id));
create policy email_inv_trip_delete on public.trip_email_invites for delete to authenticated using (private.is_member(trip_id));

create function private.my_email() returns text language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users where id = (select auth.uid());
$$;

-- zaproszenie (może każdy uczestnik); nie zdradza, czy konto z tym adresem istnieje
create function public.invite_by_email(p_trip uuid, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(coalesce(p_email, ''))); n int;
begin
  if not private.is_member(p_trip) then raise exception 'Brak dostępu' using errcode = '42501'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Sprawdź adres e-mail' using errcode = '22023'; end if;
  if exists (select 1 from public.trip_members m join auth.users u on u.id = m.user_id where m.trip_id = p_trip and lower(u.email) = e) then
    return 'member';
  end if;
  select count(*) into n from public.trip_email_invites where invited_by = auth.uid() and created_at > now() - interval '1 day';
  if n >= 30 then raise exception 'Za dużo zaproszeń na dziś'; end if;
  insert into public.trip_email_invites (trip_id, email, invited_by) values (p_trip, e, auth.uid())
    on conflict (trip_id, email) do nothing;
  return 'invited';
end $$;

-- zaproszenia czekające na mnie
create function public.my_invites() returns table (id uuid, trip_id uuid, name text, destination text, start_date date, end_date date,
  members int, invited_by text)
language sql stable security definer set search_path = '' as $$
  select i.id, t.id, t.name, t.destination, t.start_date, t.end_date,
    (select count(*)::int from public.trip_members m where m.trip_id = t.id),
    (select p.display_name from public.profiles p where p.id = i.invited_by)
  from public.trip_email_invites i join public.trips t on t.id = i.trip_id
  where i.email = private.my_email()
    and not exists (select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = (select auth.uid()))
  order by i.created_at desc;
$$;

create function public.answer_email_invite(p_id uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.trip_email_invites; n int;
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  select * into inv from public.trip_email_invites where id = p_id and email = private.my_email();
  if not found then raise exception 'Zaproszenie nie istnieje albo zostało anulowane' using errcode = 'P0002'; end if;
  delete from public.trip_email_invites where id = p_id;
  if not p_accept then return null; end if;
  select count(*) into n from public.trip_members where trip_id = inv.trip_id;
  if n >= 50 then raise exception 'Wyjazd ma już komplet uczestników'; end if;
  insert into public.trip_members (trip_id, user_id, display_name, role)
  select inv.trip_id, auth.uid(), p.display_name, 'member' from public.profiles p where p.id = auth.uid()
  on conflict (trip_id, user_id) do nothing;
  return inv.trip_id;
end $$;

revoke execute on function public.invite_by_email(uuid, text), public.my_invites(), public.answer_email_invite(uuid, boolean) from public, anon;
grant execute on function public.invite_by_email(uuid, text), public.my_invites(), public.answer_email_invite(uuid, boolean) to authenticated;
