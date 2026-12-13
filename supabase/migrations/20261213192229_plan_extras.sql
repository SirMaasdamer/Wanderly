-- Plan dnia, paragony, szablony list, kraj wyjazdu i identyfikatory nadawane w telefonie (tryb offline).

-- ===== plan dnia =====
alter table public.places add column start_time time, add column position int not null default 0;
alter table public.tickets add column at_time time;
create table public.plan_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  day date not null,
  at_time time,
  kind text not null default 'event' check (kind in ('event', 'travel', 'food', 'stay', 'other')),
  title text not null check (char_length(title) between 1 and 120),
  note text check (char_length(note) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.plan_items (trip_id, day);
alter table public.plan_items enable row level security;
revoke all on public.plan_items from anon;
create policy plan_items_all on public.plan_items for all to authenticated
  using (private.is_member(trip_id)) with check (private.is_member(trip_id));
alter publication supabase_realtime add table public.plan_items;

-- ===== kraj wyjazdu (ściągawka) =====
alter table public.trips add column country text check (country ~ '^[A-Z]{2}$');

-- ===== zdjęcia paragonów =====
alter table public.expenses add column receipt_path text unique,
  add constraint receipt_path_ok check (receipt_path is null or (receipt_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]{1,120}$'
    and split_part(receipt_path, '/', 1) = trip_id::text));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/pdf']);
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (select 1 from public.expenses e where e.receipt_path = storage.objects.name and private.is_member(e.trip_id)));
create policy receipts_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and exists (select 1 from public.expenses e where e.receipt_path = storage.objects.name and private.is_member(e.trip_id)));
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and exists (select 1 from public.expenses e where e.receipt_path = storage.objects.name and private.is_member(e.trip_id)));

-- ===== własne szablony list =====
create table public.list_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  items jsonb not null check (jsonb_typeof(items) = 'array' and pg_column_size(items) <= 30000),
  created_at timestamptz not null default now()
);
alter table public.list_templates enable row level security;
revoke all on public.list_templates from anon;
create policy templates_own on public.list_templates for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ===== zapis kosztu z identyfikatorem nadanym w telefonie (offline) =====
drop function public.save_expense(uuid, uuid, text, numeric, text, numeric, text, uuid, uuid, date, text, jsonb);
create function public.save_expense(p_id uuid, p_trip uuid, p_title text, p_amount numeric, p_currency text,
  p_fx_rate numeric, p_status text, p_category uuid, p_paid_by uuid, p_spent_on date, p_note text, p_shares jsonb,
  p_new_id uuid default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare eid uuid; total numeric; s numeric; n int;
begin
  -- nowy koszt z id z telefonu, który już jest w bazie (ponowna wysyłka z kolejki) → traktuj jak edycję
  if p_id is null and p_new_id is not null and exists (select 1 from public.expenses x where x.id = p_new_id) then
    p_id := p_new_id;
  end if;
  if p_id is null then
    insert into public.expenses (id, trip_id, category_id, title, amount, currency, fx_rate, status, paid_by, spent_on, note)
    values (coalesce(p_new_id, gen_random_uuid()), p_trip, p_category, trim(p_title), p_amount, upper(p_currency), p_fx_rate, p_status,
            p_paid_by, p_spent_on, nullif(trim(p_note), ''))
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
revoke execute on function public.save_expense(uuid, uuid, text, numeric, text, numeric, text, uuid, uuid, date, text, jsonb, uuid) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, numeric, text, numeric, text, uuid, uuid, date, text, jsonb, uuid) to authenticated;
