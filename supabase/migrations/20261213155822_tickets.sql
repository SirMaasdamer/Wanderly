-- Bilety i dokumenty wyjazdu: wpis z plikiem (PDF, zdjęcie, karta Wallet), numerem rezerwacji albo linkiem.
-- Wpis może należeć do miejsca z mapy. Prywatny wpis widzi tylko osoba, która go dodała.
-- Pliki leżą w prywatnym kubełku „tickets” pod ścieżką <wyjazd>/<losowy-id>/<nazwa>; dostęp do pliku
-- daje dopiero wpis w tabeli (najpierw wpis, potem wysyłka pliku).

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  place_id uuid references public.places(id) on delete set null,
  kind text not null default 'ticket' check (kind in ('transport', 'ticket', 'stay', 'doc', 'other')),
  title text not null check (char_length(title) between 1 and 120),
  code text check (char_length(code) <= 120),
  url text check (char_length(url) <= 500 and url ~ '^https?://'),
  note text check (char_length(note) <= 1000),
  valid_on date,
  is_private boolean not null default false,
  file_path text unique check (file_path is null or file_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]{1,120}$'),
  file_name text check (char_length(file_name) <= 120),
  file_type text check (char_length(file_type) <= 100),
  file_size int check (file_size between 0 and 20971520),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint ticket_file_in_trip check (file_path is null or split_part(file_path, '/', 1) = trip_id::text)
);
create index on public.tickets (trip_id);
create index on public.tickets (place_id);
alter table public.tickets enable row level security;
revoke all on public.tickets from anon;

create policy tickets_select on public.tickets for select to authenticated
  using (private.is_member(trip_id) and (not is_private or created_by = (select auth.uid())));
create policy tickets_insert on public.tickets for insert to authenticated
  with check (private.is_member(trip_id) and created_by = (select auth.uid())
    and (place_id is null or exists (select 1 from public.places p where p.id = place_id and p.trip_id = tickets.trip_id)));
create policy tickets_update on public.tickets for update to authenticated
  using (private.is_member(trip_id) and (not is_private or created_by = (select auth.uid())))
  with check (private.is_member(trip_id) and (not is_private or created_by = (select auth.uid()))
    and (place_id is null or exists (select 1 from public.places p where p.id = place_id and p.trip_id = tickets.trip_id)));
create policy tickets_delete on public.tickets for delete to authenticated
  using (private.is_member(trip_id) and (not is_private or created_by = (select auth.uid())));

-- plik ani wyjazd nie zmieniają się po dodaniu wpisu
create function private.ticket_lock() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.file_path is distinct from old.file_path or new.trip_id <> old.trip_id or new.created_by <> old.created_by then
    raise exception 'Nie można zmienić pliku ani wyjazdu biletu';
  end if;
  return new;
end $$;
create trigger tickets_lock before update on public.tickets for each row execute function private.ticket_lock();

alter publication supabase_realtime add table public.tickets;

-- ===== pliki =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tickets', 'tickets', false, 20971520,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/vnd.apple.pkpass']);

create policy tickets_files_read on storage.objects for select to authenticated
  using (bucket_id = 'tickets' and exists (select 1 from public.tickets t where t.file_path = storage.objects.name
    and private.is_member(t.trip_id) and (not t.is_private or t.created_by = (select auth.uid()))));
create policy tickets_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'tickets' and exists (select 1 from public.tickets t where t.file_path = storage.objects.name
    and t.created_by = (select auth.uid()) and private.is_member(t.trip_id)));
create policy tickets_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tickets' and exists (select 1 from public.tickets t where t.file_path = storage.objects.name
    and private.is_member(t.trip_id) and (not t.is_private or t.created_by = (select auth.uid()))));
