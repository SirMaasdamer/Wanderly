-- Rozwijanie linków z Google Maps (np. krótkie maps.app.goo.gl z „Udostępnij”): baza odczytuje, dokąd link
-- przekierowuje, i zwraca adresy po drodze. Aplikacja wyciąga z nich nazwę i współrzędne.
-- Tylko adresy Google Maps (bez zapytań do dowolnych stron); limit wspólny z wyszukiwaniem: 100 dziennie na osobę.

create function public.resolve_maps_link(p_url text)
returns text[] language plpgsql security definer set search_path = '' as $$
declare u text := btrim(coalesce(p_url, '')); resp record; n int; out text[];
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if char_length(u) > 600 or u !~* '^https://(maps\.app\.goo\.gl/|goo\.gl/maps/|(www\.|maps\.)?google\.[a-z.]{2,8}/maps|maps\.google\.[a-z.]{2,8}(/|\?|$))' then
    raise exception 'To nie jest link do Map Google' using errcode = '22023';
  end if;
  select count(*) into n from private.geocode_log l where l.user_id = auth.uid() and l.at > now() - interval '1 day';
  if n >= 100 then raise exception 'Limit na dziś wyczerpany'; end if;
  insert into private.geocode_log (user_id, at) values (auth.uid(), clock_timestamp());
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '6000');
    select * into resp from extensions.http(('GET', u,
      array[extensions.http_header('User-Agent', 'Mozilla/5.0 (compatible; Wanderly/1.0)')], null, null)::extensions.http_request);
  exception when others then return array[u];
  end;
  select array_agg(h.value) into out from unnest(resp.headers) h
    where lower(h.field) = 'location' and h.value !~* '^https://consent\.';
  return array[u] || coalesce(out, '{}');
end $$;

revoke execute on function public.resolve_maps_link(text) from public, anon;
grant execute on function public.resolve_maps_link(text) to authenticated;
