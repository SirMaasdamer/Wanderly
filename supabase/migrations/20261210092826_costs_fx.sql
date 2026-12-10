-- Koszty: kursy walut z NBP i zapis kosztu razem z podziałem na osoby.

create extension if not exists http with schema extensions;

-- Pamięć kursów: jedno zapytanie do NBP na walutę i dzień. Tylko dla funkcji, bez dostępu z aplikacji.
create table private.fx_rates (
  currency text not null,
  asked_on date not null,
  rate numeric(12,6) not null,
  effective_on date not null,
  fetched_at timestamptz not null default now(),
  primary key (currency, asked_on)
);

-- Kurs średni NBP (tabela A) z dnia wydatku albo ostatniego dnia notowań przed nim.
-- Dla dat z przyszłości (koszty planowane) bierze najnowszy kurs. Brak kursu → pusty wynik, aplikacja prosi o wpisanie.
create function public.fx_rate(p_currency text, p_date date default null)
returns table (rate numeric, effective_on date)
language plpgsql security definer set search_path = '' as $$
declare cur text := upper(p_currency); d date := least(coalesce(p_date, current_date), current_date);
        c private.fx_rates; resp record; js jsonb; last jsonb;
begin
  if auth.uid() is null then raise exception 'Zaloguj się' using errcode = '28000'; end if;
  if cur = 'PLN' then return query select 1::numeric, d; return; end if;
  if cur !~ '^[A-Z]{3}$' then return; end if;
  select * into c from private.fx_rates f where f.currency = cur and f.asked_on = d;
  if found and (d < current_date or c.fetched_at > now() - interval '3 hours') then
    return query select c.rate, c.effective_on; return;
  end if;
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
end $$;

-- Zapis kosztu i jego podziału w jednej transakcji. Działa z uprawnieniami użytkownika (RLS pilnuje dostępu).
-- p_shares: [{"member_id": "...", "amount_pln": 12.34}, ...]; suma musi się zgadzać z kwotą w złotówkach.
create function public.save_expense(p_id uuid, p_trip uuid, p_title text, p_amount numeric, p_currency text,
  p_fx_rate numeric, p_status text, p_category uuid, p_paid_by uuid, p_spent_on date, p_note text, p_shares jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare eid uuid; total numeric; s numeric; n int;
begin
  if p_id is null then
    insert into public.expenses (trip_id, category_id, title, amount, currency, fx_rate, status, paid_by, spent_on, note)
    values (p_trip, p_category, trim(p_title), p_amount, upper(p_currency), p_fx_rate, p_status, p_paid_by, p_spent_on, nullif(trim(p_note), ''))
    returning id, amount_pln into eid, total;
  else
    update public.expenses set category_id = p_category, title = trim(p_title), amount = p_amount, currency = upper(p_currency),
      fx_rate = p_fx_rate, status = p_status, paid_by = p_paid_by, spent_on = p_spent_on, note = nullif(trim(p_note), '')
    where id = p_id and trip_id = p_trip returning id, amount_pln into eid, total;
    if eid is null then raise exception 'Nie ma takiego kosztu' using errcode = 'P0002'; end if;
    delete from public.expense_shares where expense_id = eid;
  end if;
  select coalesce(sum((x->>'amount_pln')::numeric), 0), count(*) into s, n from jsonb_array_elements(coalesce(p_shares, '[]')) x;
  if n > 0 and abs(s - total) > 0.01 * n then raise exception 'Podział nie sumuje się do kwoty kosztu'; end if;
  insert into public.expense_shares (expense_id, member_id, amount_pln)
  select eid, (x->>'member_id')::uuid, (x->>'amount_pln')::numeric from jsonb_array_elements(coalesce(p_shares, '[]')) x;
  return eid;
end $$;

revoke execute on function public.fx_rate(text, date), public.save_expense(uuid, uuid, text, numeric, text, numeric, text, uuid, uuid, date, text, jsonb) from public, anon;
grant execute on function public.fx_rate(text, date), public.save_expense(uuid, uuid, text, numeric, text, numeric, text, uuid, uuid, date, text, jsonb) to authenticated;
