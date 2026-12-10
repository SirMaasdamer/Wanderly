-- Miejsca do zobaczenia (atrakcje) z położeniem na mapie oraz wyszukiwanie adresów w OpenStreetMap (Nominatim).

create table public.places (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  kind text not null default 'sight' check (kind in ('sight', 'beach', 'nature', 'food', 'stay', 'other')),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  address text check (char_length(address) <= 300),
  url text check (char_length(url) <= 500 and url ~ '^https?://'),
  note text check (char_length(note) <= 1000),
  day date,
  visited boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint places_coords check ((lat is null) = (lng is null))
);
create index on public.places (trip_id);
alter table public.places enable row level security;
revoke all on public.places from anon;
create policy places_all on public.places for all to authenticated
  using (private.is_member(trip_id)) with check (private.is_member(trip_id));
alter publication supabase_realtime add table public.places;

-- Wyszukiwanie: wyniki trzymamy 30 dni; najwyżej 1 zapytanie na sekundę do Nominatim (zasady OSM)
-- i 100 wyszukiwań dziennie na osobę.
create table private.geocode_cache (
  q text primary key,
  results jsonb not null,
  fetched_at timestamptz not null default now()
);
create table private.geocode_log (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index on private.geocode_log (user_id, at);

create function public.geocode(p_query text)
returns table (name text, address text, lat double precision, lng double precision)
language plpgsql security definer set search_path = '' as $$
declare q text := lower(trim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'))); res jsonb; resp record; n int;
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if char_length(q) < 2 or char_length(q) > 200 then return; end if;
  select c.results into res from private.geocode_cache c where c.q = q and c.fetched_at > now() - interval '30 days';
  if res is null then
    select count(*) into n from private.geocode_log l where l.user_id = auth.uid() and l.at > now() - interval '1 day';
    if n >= 100 then raise exception 'Limit wyszukiwań na dziś wyczerpany'; end if;
    perform pg_advisory_xact_lock(4711);   -- zapytania do Nominatim po kolei
    if exists (select 1 from private.geocode_log l where l.at > clock_timestamp() - interval '1 second') then
      perform pg_sleep(1);
    end if;
    insert into private.geocode_log (user_id, at) values (auth.uid(), clock_timestamp());
    begin
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '6000');
      select * into resp from extensions.http(('GET',
        'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=pl&q=' || extensions.urlencode(q),
        array[extensions.http_header('User-Agent', 'Wanderly/1.0 (https://github.com/SirMaasdamer/Wanderly)')], null, null)::extensions.http_request);
    exception when others then return;
    end;
    if resp.status <> 200 then return; end if;
    select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(x->>'name', ''), split_part(x->>'display_name', ',', 1)),
        'address', x->>'display_name', 'lat', (x->>'lat')::double precision, 'lng', (x->>'lon')::double precision)), '[]')
      into res from jsonb_array_elements(resp.content::jsonb) x;
    insert into private.geocode_cache (q, results) values (q, res)
      on conflict (q) do update set results = excluded.results, fetched_at = now();
  end if;
  return query select x->>'name', x->>'address', (x->>'lat')::double precision, (x->>'lng')::double precision
    from jsonb_array_elements(res) x;
end $$;

revoke execute on function public.geocode(text) from public, anon;
grant execute on function public.geocode(text) to authenticated;
