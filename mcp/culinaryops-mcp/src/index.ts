#!/usr/bin/env node
/**
 * culinaryops-mcp  v0.3.0
 * MCP server exposing CulinaryOps tools to the CulinaryOS AI hub.
 *
 * Hub identity:
 *   server name:  culinaryops-mcp
 *   extension id: com.culinaryos.ext.culinaryops
 *   manifest:     culinaryos.mcp.json + ../../culinaryos_extension.json
 *
 * Auth (pick one):
 *   0. Demo      — CULINARYOPS_DEMO=1 (hub discovery / offline demos; no Supabase)
 *   1. Preferred — SUPABASE_URL + SUPABASE_ANON_KEY + SUPABASE_ACCESS_TOKEN
 *   2. Fallback  — SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + CULINARYOPS_USER_ID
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

const demoMode = process.env.CULINARYOPS_DEMO === '1' || process.env.CULINARYOPS_DEMO === 'true';
const supabaseUrl = process.env.SUPABASE_URL ?? '';
const anonKey = process.env.SUPABASE_ANON_KEY ?? '';
const accessToken = process.env.SUPABASE_ACCESS_TOKEN ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const boundUserId = process.env.CULINARYOPS_USER_ID ?? '';

type AuthMode = 'demo' | 'jwt' | 'bound-service';

function fatal(message: string): never {
  console.error(message);
  process.exit(1);
}

function createSupabase(): { client: SupabaseClient | null; mode: AuthMode; userId: string | null } {
  if (demoMode) {
    console.error('[culinaryops-mcp] CULINARYOPS_DEMO=1 — hub discovery / demo payloads (no Supabase)');
    return { client: null, mode: 'demo', userId: '00000000-0000-4000-8000-000000000001' };
  }

  if (!supabaseUrl) fatal('Missing SUPABASE_URL (or set CULINARYOPS_DEMO=1 for hub demos)');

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
      '  Demo:      CULINARYOPS_DEMO=1\n' +
      '  Preferred: SUPABASE_URL + SUPABASE_ANON_KEY + SUPABASE_ACCESS_TOKEN\n' +
      '  Fallback:  SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + CULINARYOPS_USER_ID'
  );
}

type EmpJoin = { name: string; role: string; hourly_rate: number };

function asEmployee(value: unknown): EmpJoin | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as EmpJoin | undefined) ?? null;
  return value as EmpJoin;
}

function combineDateAndTime(date: string, time: string): Date {
  const t = time.length === 5 ? `${time}:00` : time;
  return new Date(`${date}T${t}`);
}

const { client: supabase, mode: authMode, userId: envUserId } = createSupabase();

async function actingUserId(): Promise<string> {
  if (authMode === 'demo') return envUserId!;
  if (authMode === 'bound-service' && envUserId) return envUserId;
  if (!supabase) throw new Error('Supabase client not initialized');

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

function db() {
  if (!supabase) throw new Error('Supabase unavailable outside demo mode');
  return supabase;
}

// ── Server ─────────────────────────────────────────────────────────────────────
const server = new McpServer({
  name: 'culinaryops-mcp',
  version: '0.3.0',
});

// ── 1. get_labor_summary ───────────────────────────────────────────────────────
server.tool(
  'get_labor_summary',
  'Summarize CulinaryOps labor cost (total wages, hours, avg hourly cost) for a date range.',
  {
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date YYYY-MM-DD'),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date YYYY-MM-DD'),
  },
  async ({ date_from, date_to }) => {
    if (authMode === 'demo') {
      const laborShifts: LaborShift[] = [
        {
          employeeId: 'demo-emp-1',
          role: 'line',
          startTime: combineDateAndTime(date_from, '08:00'),
          endTime: combineDateAndTime(date_from, '16:00'),
          hourlyRate: 22,
        },
        {
          employeeId: 'demo-emp-2',
          role: 'prep',
          startTime: combineDateAndTime(date_from, '06:00'),
          endTime: combineDateAndTime(date_from, '14:00'),
          hourlyRate: 20,
        },
      ];
      const summary = summarizeLabor(laborShifts);
      return ok({
        demo: true,
        satellite: 'CulinaryOps',
        date_from,
        date_to,
        total_hours: summary.totalHours,
        total_cost: summary.totalCost,
        avg_hourly: summary.totalHours > 0
          ? Math.round((summary.totalCost / summary.totalHours) * 100) / 100
          : 0,
        shift_count: laborShifts.length,
        coverage_by_role: summary.coverageByRole,
        breakdown: laborShifts.map((ls, i) => ({
          employee: i === 0 ? 'Alex Line' : 'Sam Prep',
          role: ls.role,
          hours: shiftHours(ls),
          cost: shiftCost(ls),
        })),
      });
    }

    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: shifts, error } = await db()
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
      satellite: 'CulinaryOps',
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
  'Get CulinaryOps food cost % and ingredient breakdown for a menu item.',
  {
    item_id: z.string().uuid().describe('menu_items row UUID'),
  },
  async ({ item_id }) => {
    if (authMode === 'demo') {
      const ingredients: CostIngredient[] = [
        { name: 'burger patty', quantity: 180, unit: 'g', costPerUnit: 0.02 },
        { name: 'brioche bun', quantity: 1, unit: 'ea', costPerUnit: 0.55 },
      ];
      const recipe = costRecipe(ingredients, 14, 1);
      return ok({
        demo: true,
        satellite: 'CulinaryOps',
        item_id,
        name: 'Demo Smash Burger',
        sale_price: 14,
        ingredient_cost: recipe.totalCost,
        food_cost_pct: recipe.foodCostPct,
        status: recipe.foodCostPct <= 30 ? 'good' : recipe.foodCostPct <= 35 ? 'watch' : 'high',
        breakdown: recipe.ingredientCosts,
      });
    }

    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: item, error: itemErr } = await db()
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
      satellite: 'CulinaryOps',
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
  'Log a CulinaryOps waste event for an ingredient.',
  {
    ingredient: z.string().min(1).max(200).describe('Name of the wasted ingredient'),
    quantity_grams: z.number().positive().describe('Amount wasted in grams'),
    cost_per_gram: z.number().nonnegative().describe('Current cost per gram'),
    reason: z.enum(['spoilage', 'trim', 'overcook', 'drop', 'expired', 'other']),
    log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Date YYYY-MM-DD (defaults to today)'),
    notes: z.string().max(2000).optional(),
  },
  async ({ ingredient, quantity_grams, cost_per_gram, reason, log_date, notes }) => {
    const waste_cost = Math.round(quantity_grams * cost_per_gram * 100) / 100;

    if (authMode === 'demo') {
      return ok({
        demo: true,
        satellite: 'CulinaryOps',
        message: 'Waste event logged successfully (demo — not persisted).',
        record: {
          id: '00000000-0000-4000-8000-0000000000aa',
          ingredient,
          quantity_grams,
          cost_per_gram,
          reason,
          notes: notes ?? null,
          log_date: log_date ?? new Date().toISOString().split('T')[0],
        },
        waste_cost,
      });
    }

    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data, error } = await db()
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
      satellite: 'CulinaryOps',
      message: 'Waste event logged successfully.',
      record: data,
      waste_cost,
    });
  }
);

// ── 4. get_waste_summary ───────────────────────────────────────────────────────
server.tool(
  'get_waste_summary',
  'Get CulinaryOps waste cost summary and top offenders for a date range.',
  {
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date YYYY-MM-DD'),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date YYYY-MM-DD'),
  },
  async ({ date_from, date_to }) => {
    if (authMode === 'demo') {
      const entries: WasteEntry[] = [
        { date: date_from, ingredient: 'salmon', quantity: 200, reason: 'spoilage', costPerGram: 0.05 },
        { date: date_to, ingredient: 'herbs', quantity: 40, reason: 'trim', costPerGram: 0.1 },
      ];
      const summary = summarizeWaste(entries);
      return ok({
        demo: true,
        satellite: 'CulinaryOps',
        date_from,
        date_to,
        log_count: entries.length,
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

    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: logs, error } = await db()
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
      satellite: 'CulinaryOps',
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
  'List CulinaryOps vendors for the authenticated user with open PO counts.',
  {},
  async () => {
    if (authMode === 'demo') {
      return ok({
        demo: true,
        satellite: 'CulinaryOps',
        vendor_count: 2,
        vendors: [
          {
            id: '00000000-0000-4000-8000-0000000000b1',
            name: 'Sysco Demo',
            contact_name: 'Jordan',
            email: 'jordan@example.com',
            phone: null,
            active: true,
            open_pos: 1,
          },
          {
            id: '00000000-0000-4000-8000-0000000000b2',
            name: 'Local Produce Co',
            contact_name: 'Riley',
            email: null,
            phone: '555-0100',
            active: true,
            open_pos: 0,
          },
        ],
      });
    }

    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: vendors, error } = await db()
      .from('vendors')
      .select('id, name, contact_name, email, phone, active, created_at')
      .eq('user_id', user_id)
      .eq('active', true)
      .order('name');

    if (error) return err(error.message);
    if (!vendors || vendors.length === 0) return ok({ message: 'No vendors found.', vendors: [] });

    const { data: pos } = await db()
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

    return ok({ satellite: 'CulinaryOps', vendor_count: result.length, vendors: result });
  }
);

// ── 6. create_purchase_order ───────────────────────────────────────────────────
server.tool(
  'create_purchase_order',
  'Create a CulinaryOps purchase order for a vendor with one or more line items.',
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
    const estimated_total = items.reduce((s, i) => s + i.quantity * (i.unit_cost ?? 0), 0);

    if (authMode === 'demo') {
      return ok({
        demo: true,
        satellite: 'CulinaryOps',
        message: 'Purchase order created successfully (demo — not persisted).',
        po_id: '00000000-0000-4000-8000-0000000000c1',
        vendor: 'Demo Vendor',
        vendor_id,
        status: 'draft',
        order_date: order_date ?? new Date().toISOString().split('T')[0],
        line_item_count: items.length,
        estimated_total: Math.round(estimated_total * 100) / 100,
      });
    }

    let user_id: string;
    try {
      user_id = await actingUserId();
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }

    const { data: vendor, error: vErr } = await db()
      .from('vendors')
      .select('id, name')
      .eq('id', vendor_id)
      .eq('user_id', user_id)
      .single();

    if (vErr || !vendor) return err('Vendor not found or access denied.');

    const { data: po, error: poErr } = await db()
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

    const { error: liErr } = await db().from('po_line_items').insert(lineItems);
    if (liErr) {
      await db().from('purchase_orders').delete().eq('id', po.id).eq('user_id', user_id);
      return err(`PO created but line items failed: ${liErr.message}`);
    }

    return ok({
      satellite: 'CulinaryOps',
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
console.error(
  `[culinaryops-mcp] ready for CulinaryOS hub (mode=${authMode}, extension=com.culinaryos.ext.culinaryops)`
);
