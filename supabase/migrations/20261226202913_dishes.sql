-- Dania warte spróbowania w wyjeździe, z restauracjami (miejscami z mapy), w których są polecane.

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  kind text not null default 'dish' check (kind in ('dish', 'snack', 'dessert', 'drink', 'product')),
  note text check (char_length(note) <= 1000),
  tried boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, trip_id)
);
create index on public.dishes (trip_id);
create index on public.dishes (created_by);
alter table public.dishes enable row level security;
revoke all on public.dishes from anon;
create policy dishes_all on public.dishes for all to authenticated
  using (private.is_member(trip_id)) with check (private.is_member(trip_id));

-- Danie i restauracja muszą być z tego samego wyjazdu: pilnują tego klucze złożone (id, trip_id).
alter table public.places add constraint places_id_trip_key unique (id, trip_id);
create table public.dish_places (
  dish_id uuid not null,
  place_id uuid not null,
  trip_id uuid not null,
  primary key (dish_id, place_id),
  foreign key (dish_id, trip_id) references public.dishes (id, trip_id) on delete cascade,
  foreign key (place_id, trip_id) references public.places (id, trip_id) on delete cascade
);
create index on public.dish_places (place_id, trip_id);
create index on public.dish_places (dish_id, trip_id);
alter table public.dish_places enable row level security;
revoke all on public.dish_places from anon;
create policy dish_places_all on public.dish_places for all to authenticated
  using (private.is_member(trip_id)) with check (private.is_member(trip_id));

-- Zmiany na żywo: każdy zapis dania przechodzi przez tabelę dishes, więc wystarczy ona.
alter publication supabase_realtime add table public.dishes;

-- Zapis dania razem z restauracjami. Identyfikator nadaje telefon (tryb offline): ponowna wysyłka z kolejki nic nie dubluje.
-- Restauracje usunięte w międzyczasie są pomijane, żeby nie przepadło całe danie.
create function public.save_dish(p_id uuid, p_trip uuid, p_name text, p_kind text, p_note text, p_places uuid[], p_new boolean default false)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare did uuid;
begin
  if coalesce(array_length(p_places, 1), 0) > 50 then raise exception 'Za dużo restauracji przy jednym daniu'; end if;
  update public.dishes set name = trim(p_name), kind = p_kind, note = nullif(trim(p_note), '')
    where id = p_id and trip_id = p_trip returning id into did;
  if did is null then
    if not p_new then raise exception 'Nie ma takiego dania' using errcode = 'P0002'; end if;
    insert into public.dishes (id, trip_id, name, kind, note)
      values (p_id, p_trip, trim(p_name), p_kind, nullif(trim(p_note), '')) returning id into did;
  end if;
  delete from public.dish_places d where d.dish_id = did;
  insert into public.dish_places (dish_id, place_id, trip_id)
    select did, p.id, p_trip from public.places p where p.trip_id = p_trip and p.id = any(coalesce(p_places, '{}'));
  return did;
end $$;
revoke execute on function public.save_dish(uuid, uuid, text, text, text, uuid[], boolean) from public, anon;
grant execute on function public.save_dish(uuid, uuid, text, text, text, uuid[], boolean) to authenticated;
