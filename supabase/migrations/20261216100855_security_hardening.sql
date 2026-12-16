-- Wanderly: poprawki po audycie bezpieczeństwa (2026-12-16)

-- 1. trip_members: zalogowani zmieniają tylko imię i rolę. Bez tego organizator mógł wpisać do wiersza
--    user_id dowolnego konta (dopisać kogoś bez zgody), a uczestnik przenieść swój wiersz (trip_id).
revoke update on public.trip_members from authenticated;
grant update (display_name, role) on public.trip_members to authenticated;

-- 4. Zaproszenia e-mailem tylko dla kont z potwierdzonym adresem
create or replace function private.my_email()
returns text
language sql stable security definer set search_path = ''
as $$
  select lower(email) from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
$$;

-- 2a. resolve_maps_link: dokładny wzorzec domen Google (wcześniej przechodziło np. google.evil.com/maps).
--     Ten sam wzorzec ma isGoogleMaps w web/logic.js.
create or replace function public.resolve_maps_link(p_url text)
returns text[]
language plpgsql security definer set search_path = ''
as $function$
declare u text := btrim(coalesce(p_url, '')); resp record; n int; out text[];
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if char_length(u) > 600 or u !~* '^https://(maps\.app\.goo\.gl/|goo\.gl/maps/|((www|maps)\.)?google\.(com?\.)?[a-z]{2,3}/maps|maps\.google\.(com?\.)?[a-z]{2,3}(/|\?|$))' then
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
end $function$;

-- 2b. Powiadomienia tylko przez usługi push przeglądarek (ten sam wzorzec ma PUSH_HOST w funkcji daily-push)
create or replace function private.push_endpoint_ok(p_endpoint text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(p_endpoint ~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/', false);
$$;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if not private.push_endpoint_ok(p_endpoint) then
    raise exception 'Ta przeglądarka używa nieobsługiwanej usługi powiadomień' using errcode = '22023';
  end if;
  if (select count(*) from public.push_subscriptions where user_id = auth.uid()) >= 10 then
    delete from public.push_subscriptions where id = (select id from public.push_subscriptions where user_id = auth.uid() order by created_at limit 1);
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth);
end $function$;

-- 2c. Test powiadomień najwyżej raz na minutę na osobę; woła tylko funkcja daily-push (service_role)
create table private.push_test_log (user_id uuid primary key, at timestamptz not null);
alter table private.push_test_log enable row level security;

create or replace function public.push_test_slot(p_user uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $function$
begin
  insert into private.push_test_log as l (user_id, at) values (p_user, now())
  on conflict (user_id) do update set at = excluded.at where l.at < now() - interval '1 minute';
  return found;
end $function$;
revoke execute on function public.push_test_slot(uuid) from public, anon, authenticated;
grant execute on function public.push_test_slot(uuid) to service_role;

-- 3a. fx_rate: najwyżej 100 pobrań z NBP dziennie na osobę (odpowiedzi z pamięci się nie liczą)
create table private.fx_log (user_id uuid not null, at timestamptz not null default now());
create index fx_log_user_at on private.fx_log (user_id, at);
alter table private.fx_log enable row level security;

create or replace function public.fx_rate(p_currency text, p_date date default null)
returns table(rate numeric, effective_on date)
language plpgsql security definer set search_path = ''
as $function$
declare cur text := upper(p_currency); d date := least(coalesce(p_date, current_date), current_date);
        c private.fx_rates; resp record; js jsonb; last jsonb; n int;
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if cur = 'PLN' then return query select 1::numeric, d; return; end if;
  if cur !~ '^[A-Z]{3}$' then return; end if;
  select * into c from private.fx_rates f where f.currency = cur and f.asked_on = d;
  if found and (d < current_date or c.fetched_at > now() - interval '3 hours') then
    return query select c.rate, c.effective_on; return;
  end if;
  select count(*) into n from private.fx_log l where l.user_id = auth.uid() and l.at > now() - interval '1 day';
  if n >= 100 then
    if c.currency is not null then return query select c.rate, c.effective_on; end if;
    return;
  end if;
  delete from private.fx_log l where l.user_id = auth.uid() and l.at < now() - interval '1 day';
  insert into private.fx_log (user_id) values (auth.uid());
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '4000');
    select * into resp from extensions.http_get(format('https://api.nbp.pl/api/exchangerates/rates/a/%s/%s/%s/?format=json',
      lower(cur), d - 10, d));
  exception when others then
    if c.currency is not null then return query select c.rate, c.effective_on; end if;
    return;
  end;
  if resp.status <> 200 then
    if c.currency is not null then return query select c.rate, c.effective_on; end if;
    return;
  end if;
  js := resp.content::jsonb;
  last := js->'rates'->(jsonb_array_length(js->'rates') - 1);
  insert into private.fx_rates (currency, asked_on, rate, effective_on)
  values (cur, d, (last->>'mid')::numeric, (last->>'effectiveDate')::date)
  on conflict (currency, asked_on) do update set rate = excluded.rate, effective_on = excluded.effective_on, fetched_at = now();
  return query select (last->>'mid')::numeric, (last->>'effectiveDate')::date;
end $function$;

-- 3b. geocode: w kolejce do Nominatim czekamy najwyżej 3 s, potem prosimy o ponowienie
create or replace function public.geocode(p_query text, p_lat double precision default null, p_lng double precision default null)
returns table(name text, address text, lat double precision, lng double precision)
language plpgsql security definer set search_path = ''
as $function$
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
    perform set_config('lock_timeout', '3s', true);
    begin
      perform pg_advisory_xact_lock(4711);   -- zapytania do Nominatim po kolei
    exception when lock_not_available then
      raise exception 'Wyszukiwarka jest teraz zajęta. Spróbuj za chwilę.';
    end;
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
end $function$;

-- 7. RLS także na tabelach w private (role aplikacji i tak nie mają do nich uprawnień;
--    funkcje działają jako właściciel postgres, więc RLS ich nie blokuje)
alter table private.fx_rates enable row level security;
alter table private.geocode_cache enable row level security;
alter table private.geocode_log enable row level security;
alter table private.admins enable row level security;
