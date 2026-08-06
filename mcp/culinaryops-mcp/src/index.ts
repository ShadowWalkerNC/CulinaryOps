/**
 * culinaryops-mcp  v0.3.0
 * MCP server exposing CulinaryOps tools to the CulinaryOS AI hub.
 *
 * Auth (pick one):
 *   1. Preferred — SUPABASE_URL + SUPABASE_ANON_KEY + SUPABASE_ACCESS_TOKEN
 *      RLS applies; identity comes from the JWT (auth.uid()).
 *   2. Fallback  — SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + CULINARYOPS_USER_ID
 *      Service role bypasses RLS; identity is hard-bound from env (never from tools).
 *
 * Tools never accept a caller-supplied user_id (prevents IDOR).
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { summarizeLabor, shiftCost, shiftHours, type Shift as LaborShift } from '@culinaryops/labor-engine';
import { costRecipe, type CostIngredient } from '@culinaryops/food-cost-engine';
import { summarizeWaste, type WasteEntry } from '@culinaryops/waste-engine';

// ── Auth / client ──────────────────────────────────────────────────────────────

const supabaseUrl = process.env.SUPABASE_URL ?? '';
const anonKey = process.env.SUPABASE_ANON_KEY ?? '';
const accessToken = process.env.SUPABASE_ACCESS_TOKEN ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const boundUserId = process.env.CULINARYOPS_USER_ID ?? '';

type AuthMode = 'jwt' | 'bound-service';

function fatal(message: string): never {
  console.error(message);
  process.exit(1);
}

function createSupabase(): { client: SupabaseClient; mode: AuthMode; userId: string | null } {
  if (!supabaseUrl) fatal('Missing SUPABASE_URL');

  if (accessToken && anonKey) {
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return { client, mode: 'jwt', userId: null };
  }

  if (serviceKey && boundUserId) {
    if (!z.string().uuid().safeParse(boundUserId).success) {
      fatal('CULINARYOPS_USER_ID must be a valid UUID');
    }
    const client = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return { client, mode: 'bound-service', userId: boundUserId };
  }

  fatal(
    'Configure MCP auth:\n' +
      '  Preferred: SUPABASE_URL + SUPABASE_ANON_KEY + SUPABASE_ACCESS_TOKEN\n' +
      '  Fallback:  SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + CULINARYOPS_USER_ID'
  );
}

type EmpJoin = { name: string; role: string; hourly_rate: number };

/** Supabase typings may treat a many-to-one embed as T | T[]. */
function asEmployee(value: unknown): EmpJoin | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as EmpJoin | undefined) ?? null;
  return value as EmpJoin;
}

function combineDateAndTime(date: string, time: string): Date {
  // time may be HH:MM or HH:MM:SS
  const t = time.length === 5 ? `${time}:00` : time;
  return new Date(`${date}T${t}`);
}

const { client: supabase, mode: authMode, userId: envUserId } = createSupabase();

/** Resolve the acting user id. Never taken from tool arguments. */
async function actingUserId(): Promise<string> {
  if (authMode === 'bound-service' && envUserId) return envUserId;

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Unable to resolve authenticated user from SUPABASE_ACCESS_TOKEN');
  }
  return data.user.id;
}

function err(msg: string) {
  return { content: [{ type: 'text' as const, text: `Error: ${msg}` }], isError: true };
}

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

// ── Server ─────────────────────────────────────────────────────────────────────
const server = new McpServer({ name: 'culinaryops-mcp', version: '0.3.0' });

// ── 1. get_labor_summary ───────────────────────────────────────────────────────
server.tool(
  'get_labor_summary',
  'Summarize labor cost (total wages, hours, avg hourly cost) for a date range.',
  {
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date YYYY-MM-DD'),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date YYYY-MM-DD'),
  },
  async ({ date_from, date_to }) => {
    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: shifts, error } = await supabase
      .from('shifts')
      .select('id, employee_id, shift_date, start_time, end_time, actual_hours, employees(name, role, hourly_rate)')
      .eq('user_id', user_id)
      .gte('shift_date', date_from)
      .lte('shift_date', date_to);

    if (error) return err(error.message);
    if (!shifts || shifts.length === 0) {
      return ok({ message: 'No shifts found for the given date range.', date_from, date_to, total_cost: 0 });
    }

    const laborShifts: LaborShift[] = shifts.map((s) => {
      const emp = asEmployee(s.employees);
      return {
        employeeId: s.employee_id as string,
        role: emp?.role ?? 'unknown',
        startTime: combineDateAndTime(s.shift_date as string, s.start_time as string),
        endTime: combineDateAndTime(s.shift_date as string, s.end_time as string),
        hourlyRate: Number(emp?.hourly_rate ?? 0),
      };
    });

    const summary = summarizeLabor(laborShifts);
    const breakdown = shifts.map((s, i) => {
      const emp = asEmployee(s.employees);
      const ls = laborShifts[i];
      return {
        employee: emp?.name ?? 'Unknown',
        role: emp?.role ?? '—',
        hours: shiftHours(ls),
        cost: shiftCost(ls),
      };
    });

    return ok({
      date_from,
      date_to,
      total_hours: summary.totalHours,
      total_cost: summary.totalCost,
      avg_hourly: summary.totalHours > 0
        ? Math.round((summary.totalCost / summary.totalHours) * 100) / 100
        : 0,
      shift_count: shifts.length,
      coverage_by_role: summary.coverageByRole,
      breakdown,
    });
  }
);

// ── 2. get_food_cost ───────────────────────────────────────────────────────────
server.tool(
  'get_food_cost',
  'Get the food cost % and ingredient breakdown for a menu item.',
  {
    item_id: z.string().uuid().describe('menu_items row UUID'),
  },
  async ({ item_id }) => {
    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: item, error: itemErr } = await supabase
      .from('menu_items')
      .select('id, name, menu_price, menu_item_ingredients(name, quantity, unit, cost_per_unit)')
      .eq('id', item_id)
      .eq('user_id', user_id)
      .single();

    if (itemErr) return err(itemErr.message);
    if (!item) return err('Menu item not found.');

    const ingredients: CostIngredient[] = (
      (item.menu_item_ingredients as Array<{
        name: string;
        quantity: number;
        unit: string;
        cost_per_unit: number;
      }>) ?? []
    ).map((i) => ({
      name: i.name,
      quantity: Number(i.quantity),
      unit: i.unit,
      costPerUnit: Number(i.cost_per_unit),
    }));

    const recipe = costRecipe(ingredients, Number(item.menu_price), 1);
    const fcPct = recipe.foodCostPct;

    return ok({
      item_id: item.id,
      name: item.name,
      sale_price: Number(item.menu_price),
      ingredient_cost: recipe.totalCost,
      food_cost_pct: fcPct,
      status: fcPct <= 0 && Number(item.menu_price) <= 0
        ? 'no_price'
        : fcPct <= 30
          ? 'good'
          : fcPct <= 35
            ? 'watch'
            : 'high',
      breakdown: recipe.ingredientCosts,
    });
  }
);

// ── 3. log_waste ───────────────────────────────────────────────────────────────
server.tool(
  'log_waste',
  'Log a waste event for an ingredient.',
  {
    ingredient: z.string().min(1).max(200).describe('Name of the wasted ingredient'),
    quantity_grams: z.number().positive().describe('Amount wasted in grams'),
    cost_per_gram: z.number().nonnegative().describe('Current cost per gram'),
    reason: z.enum(['spoilage', 'trim', 'overcook', 'drop', 'expired', 'other']),
    log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Date YYYY-MM-DD (defaults to today)'),
    notes: z.string().max(2000).optional(),
  },
  async ({ ingredient, quantity_grams, cost_per_gram, reason, log_date, notes }) => {
    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data, error } = await supabase
      .from('waste_logs')
      .insert({
        user_id,
        ingredient,
        quantity_grams,
        cost_per_gram,
        reason,
        notes: notes ?? null,
        log_date: log_date ?? new Date().toISOString().split('T')[0],
      })
      .select()
      .single();

    if (error) return err(error.message);
    return ok({
      message: 'Waste event logged successfully.',
      record: data,
      waste_cost: Math.round(quantity_grams * cost_per_gram * 100) / 100,
    });
  }
);

// ── 4. get_waste_summary ───────────────────────────────────────────────────────
server.tool(
  'get_waste_summary',
  'Get waste cost summary and top offenders for a date range.',
  {
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date YYYY-MM-DD'),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date YYYY-MM-DD'),
  },
  async ({ date_from, date_to }) => {
    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: logs, error } = await supabase
      .from('waste_logs')
      .select('ingredient, quantity_grams, cost_per_gram, reason, log_date')
      .eq('user_id', user_id)
      .gte('log_date', date_from)
      .lte('log_date', date_to)
      .order('log_date', { ascending: false });

    if (error) return err(error.message);
    if (!logs || logs.length === 0) {
      return ok({ message: 'No waste logs for this period.', date_from, date_to, total_cost: 0 });
    }

    const entries: WasteEntry[] = logs.map((l) => ({
      date: l.log_date,
      ingredient: l.ingredient,
      quantity: Number(l.quantity_grams),
      reason: l.reason as WasteEntry['reason'],
      costPerGram: Number(l.cost_per_gram),
    }));

    const summary = summarizeWaste(entries);

    return ok({
      date_from,
      date_to,
      log_count: logs.length,
      total_cost: summary.totalCost,
      total_grams: summary.totalGrams,
      top_offenders: summary.topWastedIngredients.map((t) => ({
        name: t.ingredient,
        total_cost: t.cost,
        grams: t.grams,
      })),
      by_reason: Object.fromEntries(
        Object.entries(summary.byReason).map(([k, v]) => [
          k,
          { grams: v.grams, cost: Math.round(v.cost * 100) / 100 },
        ])
      ),
    });
  }
);

// ── 5. list_vendors ────────────────────────────────────────────────────────────
server.tool(
  'list_vendors',
  'List all vendors for the authenticated user with open PO counts.',
  {},
  async () => {
    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: vendors, error } = await supabase
      .from('vendors')
      .select('id, name, contact_name, email, phone, active, created_at')
      .eq('user_id', user_id)
      .eq('active', true)
      .order('name');

    if (error) return err(error.message);
    if (!vendors || vendors.length === 0) return ok({ message: 'No vendors found.', vendors: [] });

    const { data: pos } = await supabase
      .from('purchase_orders')
      .select('vendor_id, status')
      .eq('user_id', user_id)
      .in('status', ['draft', 'sent', 'received']);

    const openByVendor: Record<string, number> = {};
    for (const po of pos ?? []) {
      openByVendor[po.vendor_id] = (openByVendor[po.vendor_id] ?? 0) + 1;
    }

    const result = vendors.map((v) => ({
      ...v,
      open_pos: openByVendor[v.id] ?? 0,
    }));

    return ok({ vendor_count: result.length, vendors: result });
  }
);

// ── 6. create_purchase_order ───────────────────────────────────────────────────
server.tool(
  'create_purchase_order',
  'Create a purchase order for a vendor with one or more line items.',
  {
    vendor_id: z.string().uuid().describe('vendors row UUID (must belong to the authenticated user)'),
    order_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Order date YYYY-MM-DD'),
    items: z
      .array(
        z.object({
          name: z.string().min(1).max(200),
          quantity: z.number().positive(),
          unit: z.string().min(1).max(50),
          unit_cost: z.number().nonnegative().optional(),
        })
      )
      .min(1)
      .max(200)
      .describe('Line items for the PO'),
  },
  async ({ vendor_id, order_date, items }) => {
    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    // Verify vendor belongs to bound/authenticated user (defense in depth; RLS also enforces)
    const { data: vendor, error: vErr } = await supabase
      .from('vendors')
      .select('id, name')
      .eq('id', vendor_id)
      .eq('user_id', user_id)
      .single();

    if (vErr || !vendor) return err('Vendor not found or access denied.');

    const estimated_total = items.reduce((s, i) => s + i.quantity * (i.unit_cost ?? 0), 0);

    const { data: po, error: poErr } = await supabase
      .from('purchase_orders')
      .insert({
        user_id,
        vendor_id,
        status: 'draft',
        order_date: order_date ?? new Date().toISOString().split('T')[0],
      })
      .select()
      .single();

    if (poErr) return err(poErr.message);

    const lineItems = items.map((i) => ({
      po_id: po.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      unit_cost: i.unit_cost ?? null,
    }));

    const { error: liErr } = await supabase.from('po_line_items').insert(lineItems);
    if (liErr) {
      // Best-effort cleanup so we don't leave an empty draft PO
      await supabase.from('purchase_orders').delete().eq('id', po.id).eq('user_id', user_id);
      return err(`PO created but line items failed: ${liErr.message}`);
    }

    return ok({
      message: 'Purchase order created successfully.',
      po_id: po.id,
      vendor: vendor.name,
      status: 'draft',
      line_item_count: items.length,
      estimated_total: Math.round(estimated_total * 100) / 100,
    });
  }
);

// ── Start ──────────────────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
