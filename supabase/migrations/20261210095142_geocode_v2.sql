-- Wyszukiwanie miejsc: nazwy po polsku albo angielsku (zamiast tylko lokalnych, np. greckich)
-- i wyniki najpierw z okolicy wyjazdu (p_lat, p_lng: środek mapy).

drop function public.geocode(text);

create function public.geocode(p_query text, p_lat double precision default null, p_lng double precision default null)
returns table (name text, address text, lat double precision, lng double precision)
language plpgsql security definer set search_path = '' as $$
declare v_q text := lower(trim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g')));
        box text := ''; v_key text; res jsonb; resp record; n int;
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if char_length(v_q) < 2 or char_length(v_q) > 200 then return; end if;
  if p_lat between -89 and 89 and p_lng between -179 and 179 then
    box := format('&viewbox=%s,%s,%s,%s', round((p_lng - 1.5)::numeric, 2), round((p_lat + 1.5)::numeric, 2),
                                         round((p_lng + 1.5)::numeric, 2), round((p_lat - 1.5)::numeric, 2));
  end if;
  v_key := v_q || box;
  select c.results into res from private.geocode_cache c where c.q = v_key and c.fetched_at > now() - interval '30 days';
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
        'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&namedetails=1&accept-language=pl,en' || box
          || '&q=' || extensions.urlencode(v_q),
        array[extensions.http_header('User-Agent', 'Wanderly/1.0 (https://github.com/SirMaasdamer/Wanderly)')], null, null)::extensions.http_request);
    exception when others then return;
    end;
    if resp.status <> 200 then return; end if;
    select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(x->'namedetails'->>'name:pl', ''), nullif(x->'namedetails'->>'name:en', ''),
                         nullif(x->>'name', ''), split_part(x->>'display_name', ',', 1)),
        'address', x->>'display_name', 'lat', (x->>'lat')::double precision, 'lng', (x->>'lon')::double precision)), '[]')
      into res from jsonb_array_elements(resp.content::jsonb) x;
    insert into private.geocode_cache (q, results) values (v_key, res)
      on conflict (q) do update set results = excluded.results, fetched_at = now();
  end if;
  return query select x->>'name', x->>'address', (x->>'lat')::double precision, (x->>'lng')::double precision
    from jsonb_array_elements(res) x;
end $$;

revoke execute on function public.geocode(text, double precision, double precision) from public, anon;
grant execute on function public.geocode(text, double precision, double precision) to authenticated;
