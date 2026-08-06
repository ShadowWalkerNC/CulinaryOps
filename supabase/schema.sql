-- CulinaryOps Supabase Schema
-- Modules: labor, food_cost, vendor, waste
--
-- Security notes:
-- - RLS is enabled on every table; policies bind rows to auth.uid().
-- - Parent FKs (employee_id, vendor_id) must belong to the same auth user.
-- - Child tables inherit ownership via EXISTS checks on the parent.
-- - MCP must NOT accept caller-supplied user_id; bind identity via env / JWT.

-- ============================================================
-- LABOR
-- ============================================================

create table if not exists employees (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users on delete cascade not null,
  name         text not null,
  role         text not null,
  hourly_rate  numeric(8,2) not null default 0 check (hourly_rate >= 0),
  active       boolean not null default true,
  created_at   timestamptz default now()
);

create table if not exists shifts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users on delete cascade not null,
  employee_id  uuid references employees on delete cascade not null,
  shift_date   date not null,
  shift_name   text not null,  -- AM, PM, Brunch, Dinner
  start_time   time not null,
  end_time     time not null,
  actual_hours numeric(5,2) check (actual_hours is null or actual_hours >= 0),
  created_at   timestamptz default now()
);

-- ============================================================
-- FOOD COST
-- ============================================================

create table if not exists menu_items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users on delete cascade not null,
  name         text not null,
  menu_price   numeric(8,2) not null check (menu_price >= 0),
  category     text,
  active       boolean not null default true,
  created_at   timestamptz default now()
);

create table if not exists menu_item_ingredients (
  id            uuid primary key default gen_random_uuid(),
  menu_item_id  uuid references menu_items on delete cascade not null,
  name          text not null,
  quantity      numeric(10,4) not null check (quantity >= 0),
  unit          text not null,
  cost_per_unit numeric(10,6) not null check (cost_per_unit >= 0)
);

-- ============================================================
-- VENDOR
-- ============================================================

create table if not exists vendors (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users on delete cascade not null,
  name         text not null,
  contact_name text,
  email        text,
  phone        text,
  active       boolean not null default true,
  created_at   timestamptz default now()
);

create table if not exists purchase_orders (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users on delete cascade not null,
  vendor_id    uuid references vendors on delete restrict not null,
  status       text not null default 'draft'
               check (status in ('draft', 'sent', 'received', 'invoiced')),
  order_date   date not null default current_date,
  created_at   timestamptz default now()
);

create table if not exists po_line_items (
  id           uuid primary key default gen_random_uuid(),
  po_id        uuid references purchase_orders on delete cascade not null,
  name         text not null,
  quantity     numeric(10,4) not null check (quantity > 0),
  unit         text not null,
  unit_cost    numeric(10,4) check (unit_cost is null or unit_cost >= 0),
  received_qty numeric(10,4) check (received_qty is null or received_qty >= 0)
);

-- ============================================================
-- WASTE
-- ============================================================

create table if not exists waste_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references auth.users on delete cascade not null,
  log_date       date not null default current_date,
  ingredient     text not null,
  quantity_grams numeric(10,2) not null check (quantity_grams > 0),
  reason         text not null check (reason in ('spoilage','trim','overcook','drop','expired','other')),
  cost_per_gram  numeric(10,6) not null default 0 check (cost_per_gram >= 0),
  notes          text,
  created_at     timestamptz default now()
);

-- ============================================================
-- INDEXES
-- ============================================================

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

-- ============================================================
-- RLS
-- ============================================================

alter table employees              enable row level security;
alter table shifts                 enable row level security;
alter table menu_items             enable row level security;
alter table menu_item_ingredients  enable row level security;
alter table vendors                enable row level security;
alter table purchase_orders        enable row level security;
alter table po_line_items          enable row level security;
alter table waste_logs             enable row level security;

-- Employees
create policy "users manage own employees" on employees
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Shifts: row owner + employee must belong to the same user (blocks cross-tenant FK attachment)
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

-- Menu items
create policy "users manage own menu items" on menu_items
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "users manage own menu ingredients" on menu_item_ingredients
  for all
  using (
    exists (
      select 1 from menu_items m
      where m.id = menu_item_id and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from menu_items m
      where m.id = menu_item_id and m.user_id = auth.uid()
    )
  );

-- Vendors
create policy "users manage own vendors" on vendors
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- POs: row owner + vendor must belong to the same user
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

create policy "users manage own PO lines" on po_line_items
  for all
  using (
    exists (
      select 1 from purchase_orders po
      where po.id = po_id and po.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from purchase_orders po
      where po.id = po_id and po.user_id = auth.uid()
    )
  );

-- Waste
create policy "users manage own waste logs" on waste_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
