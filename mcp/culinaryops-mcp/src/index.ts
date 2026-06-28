/**
 * culinaryops-mcp  v0.2.0
 * MCP server exposing CulinaryOps tools to the CulinaryOS AI hub.
 *
 * Tools:
 *   get_labor_summary     — summarize labor cost for a date range
 *   get_food_cost         — get food cost % for a menu item
 *   log_waste             — log a waste event
 *   get_waste_summary     — get waste summary for a period
 *   list_vendors          — list vendors
 *   create_purchase_order — create a PO for a vendor
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

// ── Supabase client ────────────────────────────────────────────────────────────
const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

// ── Helpers ────────────────────────────────────────────────────────────────────
function err(msg: string) {
  return { content: [{ type: 'text' as const, text: `Error: ${msg}` }], isError: true };
}

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

// ── Server ─────────────────────────────────────────────────────────────────────
const server = new McpServer({ name: 'culinaryops-mcp', version: '0.2.0' });

// ── 1. get_labor_summary ───────────────────────────────────────────────────────
server.tool(
  'get_labor_summary',
  'Summarize labor cost (total wages, hours, avg hourly cost) for a date range.',
  {
    user_id:   z.string().uuid().describe('Supabase auth user UUID'),
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date YYYY-MM-DD'),
    date_to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date YYYY-MM-DD'),
  },
  async ({ user_id, date_from, date_to }) => {
    const { data: shifts, error } = await supabase
      .from('shifts')
      .select('start_time, end_time, hourly_rate, employees(name, position)')
      .eq('user_id', user_id)
      .gte('start_time', `${date_from}T00:00:00`)
      .lte('end_time',   `${date_to}T23:59:59`);

    if (error) return err(error.message);
    if (!shifts || shifts.length === 0) {
      return ok({ message: 'No shifts found for the given date range.', date_from, date_to, total_cost: 0 });
    }

    let totalHours = 0;
    let totalCost  = 0;
    const breakdown: { employee: string; position: string; hours: number; cost: number }[] = [];

    for (const s of shifts) {
      const start = new Date(s.start_time).getTime();
      const end   = new Date(s.end_time).getTime();
      const hours = (end - start) / 3_600_000;
      const cost  = hours * (s.hourly_rate ?? 0);
      totalHours += hours;
      totalCost  += cost;
      const emp = s.employees as { name: string; position: string } | null;
      breakdown.push({
        employee: emp?.name ?? 'Unknown',
        position: emp?.position ?? '—',
        hours:    Math.round(hours * 100) / 100,
        cost:     Math.round(cost * 100) / 100,
      });
    }

    return ok({
      date_from,
      date_to,
      total_hours: Math.round(totalHours * 100) / 100,
      total_cost:  Math.round(totalCost * 100) / 100,
      avg_hourly:  totalHours > 0 ? Math.round((totalCost / totalHours) * 100) / 100 : 0,
      shift_count: shifts.length,
      breakdown,
    });
  }
);

// ── 2. get_food_cost ───────────────────────────────────────────────────────────
server.tool(
  'get_food_cost',
  'Get the food cost % and ingredient breakdown for a menu item.',
  {
    user_id: z.string().uuid().describe('Supabase auth user UUID'),
    item_id: z.string().uuid().describe('menu_items row UUID'),
  },
  async ({ user_id, item_id }) => {
    const { data: item, error: itemErr } = await supabase
      .from('menu_items')
      .select(`
        id, name, price,
        menu_item_ingredients(
          quantity_grams,
          ingredients(name, cost_per_100g)
        )
      `)
      .eq('id', item_id)
      .eq('user_id', user_id)
      .single();

    if (itemErr) return err(itemErr.message);
    if (!item)   return err('Menu item not found.');

    type MIIRow = { quantity_grams: number; ingredients: { name: string; cost_per_100g: number } | null };
    const ingredients: MIIRow[] = (item.menu_item_ingredients as MIIRow[]) ?? [];

    const breakdown = ingredients.map((i) => {
      const cost = ((i.quantity_grams ?? 0) / 100) * (i.ingredients?.cost_per_100g ?? 0);
      return {
        name:           i.ingredients?.name ?? 'Unknown',
        quantity_grams: i.quantity_grams,
        cost:           Math.round(cost * 100) / 100,
      };
    });

    const totalCost = breakdown.reduce((s, r) => s + r.cost, 0);
    const fcPct     = item.price > 0 ? Math.round((totalCost / item.price) * 10000) / 100 : null;

    return ok({
      item_id:          item.id,
      name:             item.name,
      sale_price:       item.price,
      ingredient_cost:  Math.round(totalCost * 100) / 100,
      food_cost_pct:    fcPct,
      status:           fcPct === null ? 'no_price' : fcPct <= 30 ? 'good' : fcPct <= 35 ? 'watch' : 'high',
      breakdown,
    });
  }
);

// ── 3. log_waste ───────────────────────────────────────────────────────────────
server.tool(
  'log_waste',
  'Log a waste event for an ingredient.',
  {
    user_id:         z.string().uuid().describe('Supabase auth user UUID'),
    ingredient_name: z.string().min(1).describe('Name of the wasted ingredient'),
    quantity_grams:  z.number().positive().describe('Amount wasted in grams'),
    cost_per_100g:   z.number().nonnegative().describe('Current cost per 100 g'),
    reason:          z.enum(['spoilage', 'trim', 'overcook', 'drop', 'expired', 'other']),
    notes:           z.string().optional(),
  },
  async ({ user_id, ingredient_name, quantity_grams, cost_per_100g, reason, notes }) => {
    const waste_cost = (quantity_grams / 100) * cost_per_100g;

    const { data, error } = await supabase
      .from('waste_logs')
      .insert({
        user_id,
        ingredient_name,
        quantity_grams,
        cost_per_100g,
        waste_cost: Math.round(waste_cost * 100) / 100,
        reason,
        notes: notes ?? null,
        logged_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) return err(error.message);
    return ok({ message: 'Waste event logged successfully.', record: data });
  }
);

// ── 4. get_waste_summary ───────────────────────────────────────────────────────
server.tool(
  'get_waste_summary',
  'Get waste cost summary and top offenders for a date range.',
  {
    user_id:   z.string().uuid().describe('Supabase auth user UUID'),
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date YYYY-MM-DD'),
    date_to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date YYYY-MM-DD'),
  },
  async ({ user_id, date_from, date_to }) => {
    const { data: logs, error } = await supabase
      .from('waste_logs')
      .select('ingredient_name, quantity_grams, waste_cost, reason, logged_at')
      .eq('user_id', user_id)
      .gte('logged_at', `${date_from}T00:00:00`)
      .lte('logged_at', `${date_to}T23:59:59`)
      .order('logged_at', { ascending: false });

    if (error) return err(error.message);
    if (!logs || logs.length === 0) {
      return ok({ message: 'No waste logs for this period.', date_from, date_to, total_cost: 0 });
    }

    const totalCost   = logs.reduce((s, l) => s + (l.waste_cost ?? 0), 0);
    const totalGrams  = logs.reduce((s, l) => s + (l.quantity_grams ?? 0), 0);

    // Top offenders by cost
    const byIngredient: Record<string, number> = {};
    for (const l of logs) {
      byIngredient[l.ingredient_name] = (byIngredient[l.ingredient_name] ?? 0) + (l.waste_cost ?? 0);
    }
    const topOffenders = Object.entries(byIngredient)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, cost]) => ({ name, total_cost: Math.round(cost * 100) / 100 }));

    // By reason
    const byReason: Record<string, number> = {};
    for (const l of logs) {
      byReason[l.reason] = (byReason[l.reason] ?? 0) + (l.waste_cost ?? 0);
    }

    return ok({
      date_from,
      date_to,
      log_count:    logs.length,
      total_cost:   Math.round(totalCost * 100) / 100,
      total_grams:  Math.round(totalGrams),
      top_offenders: topOffenders,
      by_reason:    Object.fromEntries(
        Object.entries(byReason).map(([k, v]) => [k, Math.round(v * 100) / 100])
      ),
    });
  }
);

// ── 5. list_vendors ────────────────────────────────────────────────────────────
server.tool(
  'list_vendors',
  'List all vendors for the user with open PO counts.',
  { user_id: z.string().uuid().describe('Supabase auth user UUID') },
  async ({ user_id }) => {
    const { data: vendors, error } = await supabase
      .from('vendors')
      .select('id, name, contact_name, email, phone, category, created_at')
      .eq('user_id', user_id)
      .order('name');

    if (error) return err(error.message);
    if (!vendors || vendors.length === 0) return ok({ message: 'No vendors found.', vendors: [] });

    // Get open PO counts in one query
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
    user_id:   z.string().uuid().describe('Supabase auth user UUID'),
    vendor_id: z.string().uuid().describe('vendors row UUID'),
    notes:     z.string().optional().describe('Optional notes for the PO'),
    items:     z.array(z.object({
      name:     z.string().min(1),
      quantity: z.number().positive(),
      unit:     z.string().min(1),
      unit_cost: z.number().nonnegative().optional(),
    })).min(1).describe('Line items for the PO'),
  },
  async ({ user_id, vendor_id, notes, items }) => {
    // Verify vendor belongs to user
    const { data: vendor, error: vErr } = await supabase
      .from('vendors')
      .select('id, name')
      .eq('id', vendor_id)
      .eq('user_id', user_id)
      .single();

    if (vErr || !vendor) return err('Vendor not found or access denied.');

    const estimated_total = items.reduce((s, i) => s + (i.quantity * (i.unit_cost ?? 0)), 0);

    const { data: po, error: poErr } = await supabase
      .from('purchase_orders')
      .insert({
        user_id,
        vendor_id,
        status: 'draft',
        notes:  notes ?? null,
        estimated_total: Math.round(estimated_total * 100) / 100,
        created_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (poErr) return err(poErr.message);

    const lineItems = items.map((i) => ({
      po_id:     po.id,
      name:      i.name,
      quantity:  i.quantity,
      unit:      i.unit,
      unit_cost: i.unit_cost ?? null,
      total:     i.unit_cost != null ? Math.round(i.quantity * i.unit_cost * 100) / 100 : null,
    }));

    const { error: liErr } = await supabase.from('po_line_items').insert(lineItems);
    if (liErr) return err(`PO created but line items failed: ${liErr.message}`);

    return ok({
      message:         'Purchase order created successfully.',
      po_id:           po.id,
      vendor:          vendor.name,
      status:          'draft',
      line_item_count: items.length,
      estimated_total: Math.round(estimated_total * 100) / 100,
    });
  }
);

// ── Start ──────────────────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
