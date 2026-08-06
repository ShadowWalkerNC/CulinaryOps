-- Optional upgrade path for existing CulinaryOps databases.
-- Safe to run after the original scaffold schema.
-- Recreates policies with same-owner FK checks, adds constraints & indexes.

-- Status / numeric checks
alter table purchase_orders drop constraint if exists purchase_orders_status_check;
alter table purchase_orders
  add constraint purchase_orders_status_check
  check (status in ('draft', 'sent', 'received', 'invoiced'));

alter table employees drop constraint if exists employees_hourly_rate_check;
alter table employees
  add constraint employees_hourly_rate_check check (hourly_rate >= 0);

alter table menu_items drop constraint if exists menu_items_menu_price_check;
alter table menu_items
  add constraint menu_items_menu_price_check check (menu_price >= 0);

alter table menu_item_ingredients drop constraint if exists menu_item_ingredients_quantity_check;
alter table menu_item_ingredients
  add constraint menu_item_ingredients_quantity_check check (quantity >= 0);

alter table menu_item_ingredients drop constraint if exists menu_item_ingredients_cost_per_unit_check;
alter table menu_item_ingredients
  add constraint menu_item_ingredients_cost_per_unit_check check (cost_per_unit >= 0);

alter table waste_logs drop constraint if exists waste_logs_quantity_grams_check;
alter table waste_logs
  add constraint waste_logs_quantity_grams_check check (quantity_grams > 0);

alter table waste_logs drop constraint if exists waste_logs_cost_per_gram_check;
alter table waste_logs
  add constraint waste_logs_cost_per_gram_check check (cost_per_gram >= 0);

-- Indexes
create index if not exists employees_user_id_idx on employees (user_id);
create index if not exists shifts_user_id_idx on shifts (user_id);
create index if not exists shifts_shift_date_idx on shifts (shift_date);
create index if not exists shifts_employee_id_idx on shifts (employee_id);
create index if not exists menu_items_user_id_idx on menu_items (user_id);
create index if not exists menu_item_ingredients_menu_item_id_idx on menu_item_ingredients (menu_item_id);
create index if not exists vendors_user_id_idx on vendors (user_id);
create index if not exists purchase_orders_user_id_idx on purchase_orders (user_id);
create index if not exists purchase_orders_vendor_id_idx on purchase_orders (vendor_id);
create index if not exists purchase_orders_status_idx on purchase_orders (status);
create index if not exists po_line_items_po_id_idx on po_line_items (po_id);
create index if not exists waste_logs_user_id_idx on waste_logs (user_id);
create index if not exists waste_logs_log_date_idx on waste_logs (log_date);

-- Recreate policies with WITH CHECK + same-owner FK guards
drop policy if exists "users manage own employees" on employees;
create policy "users manage own employees" on employees
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users manage own shifts" on shifts;
create policy "users manage own shifts" on shifts
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from employees e
      where e.id = employee_id and e.user_id = auth.uid()
    )
  );

drop policy if exists "users manage own menu items" on menu_items;
create policy "users manage own menu items" on menu_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users manage own menu ingredients" on menu_item_ingredients;
create policy "users manage own menu ingredients" on menu_item_ingredients
  for all
  using (
    exists (select 1 from menu_items m where m.id = menu_item_id and m.user_id = auth.uid())
  )
  with check (
    exists (select 1 from menu_items m where m.id = menu_item_id and m.user_id = auth.uid())
  );

drop policy if exists "users manage own vendors" on vendors;
create policy "users manage own vendors" on vendors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users manage own POs" on purchase_orders;
create policy "users manage own POs" on purchase_orders
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from vendors v
      where v.id = vendor_id and v.user_id = auth.uid()
    )
  );

drop policy if exists "users manage own PO lines" on po_line_items;
create policy "users manage own PO lines" on po_line_items
  for all
  using (
    exists (select 1 from purchase_orders po where po.id = po_id and po.user_id = auth.uid())
  )
  with check (
    exists (select 1 from purchase_orders po where po.id = po_id and po.user_id = auth.uid())
  );

drop policy if exists "users manage own waste logs" on waste_logs;
create policy "users manage own waste logs" on waste_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
