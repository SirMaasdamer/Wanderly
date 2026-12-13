-- Powiadomienia push (Web Push): subskrypcje urządzeń, klucze VAPID i codzienne wysyłanie.
-- Klucze i sekret harmonogramu powstają w bazie / w funkcji i leżą w Vault; nikt ich nie przepisuje ręcznie.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
create policy push_own_select on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_own_delete on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

-- zapis subskrypcji tego urządzenia (to samo urządzenie po zmianie konta przechodzi na nowe konto)
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if (select count(*) from public.push_subscriptions where user_id = auth.uid()) >= 10 then
    delete from public.push_subscriptions where id = (select id from public.push_subscriptions where user_id = auth.uid() order by created_at limit 1);
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth);
end $$;

-- publiczny klucz VAPID (nie jest tajny; aplikacja potrzebuje go do subskrypcji)
create table public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
grant select on public.app_config to authenticated;
create policy app_config_read on public.app_config for select to authenticated using (key in ('vapid_public'));

-- sekret wywołań z harmonogramu, wygenerowany w bazie
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_cron_secret', 'Wanderly: sekret codziennych powiadomień');

-- tylko dla funkcji serwerowej (service_role): sekrety i zapis kluczy VAPID wygenerowanych w funkcji
create function public.push_secrets() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'cron', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret'),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private_jwk'),
    'vapid_public', (select value from public.app_config where key = 'vapid_public'));
$$;
create function public.push_set_vapid(p_public text, p_private_jwk text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.app_config where key = 'vapid_public') then return false; end if;
  perform vault.create_secret(p_private_jwk, 'vapid_private_jwk', 'Wanderly: prywatny klucz VAPID');
  insert into public.app_config (key, value) values ('vapid_public', p_public);
  return true;
end $$;
revoke execute on function public.push_secrets(), public.push_set_vapid(text, text) from public, anon, authenticated;
grant execute on function public.push_secrets(), public.push_set_vapid(text, text) to service_role;
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- codziennie o 7:00 UTC (8:00 zimą, 9:00 latem w Polsce)
select cron.schedule('wanderly-daily-push', '0 7 * * *', $cron$
  select net.http_post(
    url := 'https://kgooatbwgpnfabrmuwzl.supabase.co/functions/v1/daily-push',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
    body := '{"mode":"daily"}'::jsonb,
    timeout_milliseconds := 20000);
$cron$);
