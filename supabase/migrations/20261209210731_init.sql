-- Wanderly: schemat bazy (pierwsze wydanie).
-- Zasada dostępu: do wyjazdu i wszystkiego, co w nim jest, ma dostęp tylko zalogowany uczestnik tego wyjazdu (RLS).
-- Rzeczy, których nie da się bezpiecznie zrobić zwykłym zapisem (założenie wyjazdu, zaproszenie, dołączenie),
-- robią funkcje RPC z kontrolą uprawnień w środku.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ===================== Profile =====================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1), 'Podróżnik'), 40));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ===================== Wyjazdy i uczestnicy =====================
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  destination text check (char_length(destination) <= 80),
  start_date date,
  end_date date,
  budget numeric(12,2) check (budget >= 0),
  created_by uuid not null default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint trip_dates check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,   -- null = osoba bez konta (tylko do rozliczeń)
  display_name text not null check (char_length(display_name) between 1 and 40),
  role text not null default 'member' check (role in ('organizer', 'member')),
  created_at timestamptz not null default now(),
  unique (trip_id, user_id)
);
create index on public.trip_members (user_id);

-- Zaproszenia: baza trzyma tylko skrót SHA-256 tokenu, sam token jest wyłącznie w linku.
create table public.trip_invites (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  token_hash text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create function private.is_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = (select auth.uid()));
$$;
create function private.is_organizer(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = (select auth.uid()) and m.role = 'organizer');
$$;
create function private.member_trip(m uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select trip_id from public.trip_members where id = m;
$$;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_organizer(uuid), private.member_trip(uuid) to authenticated;

-- ===================== Koszty =====================
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  icon text check (char_length(icon) <= 20),
  position int not null default 0
);
create index on public.categories (trip_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null default 'PLN' check (currency ~ '^[A-Z]{3}$'),
  fx_rate numeric(12,6) not null default 1 check (fx_rate > 0),            -- ile PLN za 1 jednostkę waluty
  amount_pln numeric(12,2) generated always as (round(amount * fx_rate, 2)) stored,
  status text not null default 'spent' check (status in ('planned', 'spent')),
  paid_by uuid references public.trip_members(id) on delete set null,
  spent_on date,
  note text check (char_length(note) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.expenses (trip_id);

create table public.expense_shares (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.trip_members(id) on delete cascade,
  amount_pln numeric(12,2) not null check (amount_pln >= 0),
  primary key (expense_id, member_id)
);
create index on public.expense_shares (member_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_member uuid not null references public.trip_members(id) on delete cascade,
  to_member uuid not null references public.trip_members(id) on delete cascade,
  amount_pln numeric(12,2) not null check (amount_pln > 0),
  created_at timestamptz not null default now()
);
create index on public.settlements (trip_id);

-- ===================== Listy =====================
create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null check (kind in ('pack', 'todo')),
  title text not null check (char_length(title) between 1 and 120),
  category text check (char_length(category) <= 40),
  owner_member uuid references public.trip_members(id) on delete cascade,     -- ustawione = rzecz osobista
  assignee_member uuid references public.trip_members(id) on delete set null,
  due_on date,
  done boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.list_items (trip_id);

-- ===================== Kategorie startowe =====================
create function private.default_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.categories (trip_id, name, icon, position) values
    (new.id, 'Transport', 'car', 1),
    (new.id, 'Noclegi', 'bed', 2),
    (new.id, 'Jedzenie', 'food', 3),
    (new.id, 'Wejściówki i atrakcje', 'ticket', 4),
    (new.id, 'Inne', 'dots', 5);
  return new;
end $$;
create trigger trips_default_categories after insert on public.trips
  for each row execute function private.default_categories();

-- ===================== RLS =====================
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invites enable row level security;
alter table public.categories enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.settlements enable row level security;
alter table public.list_items enable row level security;

revoke all on all tables in schema public from anon;
revoke all on public.trip_invites from authenticated;   -- tylko przez funkcje

-- profile: własny + osób, z którymi dzielę wyjazd
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid()) or exists (
    select 1 from public.trip_members a join public.trip_members b on a.trip_id = b.trip_id
    where a.user_id = (select auth.uid()) and b.user_id = profiles.id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- wyjazdy: zakłada się je funkcją create_trip
create policy trips_select on public.trips for select to authenticated using (private.is_member(id));
create policy trips_update on public.trips for update to authenticated using (private.is_organizer(id)) with check (private.is_organizer(id));
create policy trips_delete on public.trips for delete to authenticated using (private.is_organizer(id));

-- uczestnicy: organizator dopisuje osoby bez konta i zarządza; każdy może zmienić swoje imię albo wypisać się
create policy members_select on public.trip_members for select to authenticated using (private.is_member(trip_id));
create policy members_insert on public.trip_members for insert to authenticated
  with check (private.is_organizer(trip_id) and user_id is null and role = 'member');
create policy members_update on public.trip_members for update to authenticated
  using (private.is_organizer(trip_id) or user_id = (select auth.uid()))
  with check (private.is_organizer(trip_id) or (user_id = (select auth.uid()) and role = 'member'));
create policy members_delete on public.trip_members for delete to authenticated
  using ((private.is_organizer(trip_id) and user_id is distinct from (select auth.uid())) or (user_id = (select auth.uid()) and role = 'member'));

-- wszystko w środku wyjazdu: każdy uczestnik czyta i zapisuje
create policy categories_all on public.categories for all to authenticated using (private.is_member(trip_id)) with check (private.is_member(trip_id));
create policy expenses_all on public.expenses for all to authenticated using (private.is_member(trip_id))
  with check (private.is_member(trip_id) and (paid_by is null or private.member_trip(paid_by) = trip_id));
create policy shares_all on public.expense_shares for all to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and private.is_member(e.trip_id)))
  with check (exists (select 1 from public.expenses e where e.id = expense_id and private.is_member(e.trip_id) and private.member_trip(member_id) = e.trip_id));
create policy settlements_all on public.settlements for all to authenticated using (private.is_member(trip_id))
  with check (private.is_member(trip_id) and private.member_trip(from_member) = trip_id and private.member_trip(to_member) = trip_id);
create policy list_items_all on public.list_items for all to authenticated using (private.is_member(trip_id))
  with check (private.is_member(trip_id)
    and (owner_member is null or private.member_trip(owner_member) = trip_id)
    and (assignee_member is null or private.member_trip(assignee_member) = trip_id));

-- ===================== Funkcje =====================
-- Nowy wyjazd: zakłada go i dopisuje autora jako organizatora.
create function public.create_trip(p_name text, p_destination text default null, p_start date default null,
                                   p_end date default null, p_budget numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; n int;
begin
  if uid is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  select count(*) into n from public.trip_members where user_id = uid and created_at > now() - interval '1 day';
  if n >= 30 then raise exception 'Za dużo nowych wyjazdów na dziś'; end if;
  insert into public.trips (name, destination, start_date, end_date, budget, created_by)
  values (trim(p_name), nullif(trim(p_destination), ''), p_start, p_end, p_budget, uid) returning id into tid;
  insert into public.trip_members (trip_id, user_id, display_name, role)
  select tid, uid, p.display_name, 'organizer' from public.profiles p where p.id = uid;
  return tid;
end $$;

-- Link z zaproszeniem: nowy token (stary przestaje działać), ważny 30 dni. Może go wygenerować każdy uczestnik.
create function public.create_invite(p_trip uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare tok text := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_');
begin
  if not private.is_member(p_trip) then raise exception 'Brak dostępu' using errcode = '42501'; end if;
  insert into public.trip_invites (trip_id, token_hash, created_by, expires_at)
  values (p_trip, encode(extensions.digest(tok, 'sha256'), 'hex'), auth.uid(), now() + interval '30 days')
  on conflict (trip_id) do update set token_hash = excluded.token_hash, created_by = excluded.created_by,
    expires_at = excluded.expires_at, created_at = now();
  return tok;
end $$;

-- Co jest w zaproszeniu (pokazujemy przed dołączeniem).
create function public.invite_info(p_token text) returns table (trip_id uuid, name text, destination text,
  start_date date, end_date date, members int, already_member boolean)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.destination, t.start_date, t.end_date,
         (select count(*)::int from public.trip_members m where m.trip_id = t.id),
         exists (select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = (select auth.uid()))
  from public.trip_invites i join public.trips t on t.id = i.trip_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and i.expires_at > now();
$$;

-- Dołączenie z linku.
create function public.join_trip(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; n int;
begin
  if uid is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  select i.trip_id into tid from public.trip_invites i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and i.expires_at > now();
  if tid is null then raise exception 'Zaproszenie wygasło albo jest nieprawidłowe' using errcode = 'P0002'; end if;
  select count(*) into n from public.trip_members where trip_id = tid;
  if n >= 50 then raise exception 'Wyjazd ma już komplet uczestników'; end if;
  insert into public.trip_members (trip_id, user_id, display_name, role)
  select tid, uid, p.display_name, 'member' from public.profiles p where p.id = uid
  on conflict (trip_id, user_id) do nothing;
  return tid;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_trip(text, text, date, date, numeric), public.create_invite(uuid),
  public.invite_info(text), public.join_trip(text) to authenticated;

-- updated_at w kosztach
create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger expenses_touch before update on public.expenses for each row execute function private.touch();

-- Zmiany na żywo dla uczestników
alter publication supabase_realtime add table public.trips, public.trip_members, public.categories,
  public.expenses, public.expense_shares, public.settlements, public.list_items;
