-- CulinaryOps Supabase Schema
-- Modules: labor, food_cost, vendor, waste

-- ============================================================
-- LABOR
-- ============================================================

create table if not exists employees (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users not null,
  name         text not null,
  role         text not null,
  hourly_rate  numeric(8,2) not null default 0,
  active       boolean not null default true,
  created_at   timestamptz default now()
);

create table if not exists shifts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users not null,
  employee_id  uuid references employees not null,
  shift_date   date not null,
  shift_name   text not null,  -- AM, PM, Brunch, Dinner
  start_time   time not null,
  end_time     time not null,
  actual_hours numeric(5,2),
  created_at   timestamptz default now()
);

-- ============================================================
-- FOOD COST
-- ============================================================

create table if not exists menu_items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users not null,
  name         text not null,
  menu_price   numeric(8,2) not null,
  category     text,
  active       boolean not null default true,
  created_at   timestamptz default now()
);

create table if not exists menu_item_ingredients (
  id           uuid primary key default gen_random_uuid(),
  menu_item_id uuid references menu_items not null,
  name         text not null,
  quantity     numeric(10,4) not null,
  unit         text not null,
  cost_per_unit numeric(10,6) not null
);

-- ============================================================
-- VENDOR
-- ============================================================

create table if not exists vendors (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users not null,
  name         text not null,
  contact_name text,
  email        text,
  phone        text,
  active       boolean not null default true,
  created_at   timestamptz default now()
);

create table if not exists purchase_orders (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users not null,
  vendor_id    uuid references vendors not null,
  status       text not null default 'draft',  -- draft, sent, received, invoiced
  order_date   date not null default current_date,
  created_at   timestamptz default now()
);

create table if not exists po_line_items (
  id           uuid primary key default gen_random_uuid(),
  po_id        uuid references purchase_orders not null,
  name         text not null,
  quantity     numeric(10,4) not null,
  unit         text not null,
  unit_cost    numeric(10,4),
  received_qty numeric(10,4)
);

-- ============================================================
-- WASTE
-- ============================================================

create table if not exists waste_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references auth.users not null,
  log_date       date not null default current_date,
  ingredient     text not null,
  quantity_grams numeric(10,2) not null,
  reason         text not null check (reason in ('spoilage','trim','overcook','drop','expired','other')),
  cost_per_gram  numeric(10,6) not null default 0,
  notes          text,
  created_at     timestamptz default now()
);

-- ============================================================
-- RLS
-- ============================================================

alter table employees         enable row level security;
alter table shifts             enable row level security;
alter table menu_items         enable row level security;
alter table menu_item_ingredients enable row level security;
alter table vendors            enable row level security;
alter table purchase_orders    enable row level security;
alter table po_line_items      enable row level security;
alter table waste_logs         enable row level security;

-- Employees
create policy "users manage own employees" on employees
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Shifts
create policy "users manage own shifts" on shifts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Menu items
create policy "users manage own menu items" on menu_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "users manage own menu ingredients" on menu_item_ingredients
  for all using (
    exists (select 1 from menu_items m where m.id = menu_item_id and m.user_id = auth.uid())
  );

-- Vendors
create policy "users manage own vendors" on vendors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- POs
create policy "users manage own POs" on purchase_orders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "users manage own PO lines" on po_line_items
  for all using (
    exists (select 1 from purchase_orders po where po.id = po_id and po.user_id = auth.uid())
  );

-- Waste
create policy "users manage own waste logs" on waste_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
