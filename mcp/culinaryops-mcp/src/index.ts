/**
 * culinaryops-mcp  v0.1.0  (stub — Supabase wiring in next sprint)
 * MCP server exposing CulinaryOps tools to the CulinaryOS AI hub.
 *
 * Tools (stubbed):
 *   get_labor_summary    — summarize labor cost for a date range
 *   get_food_cost        — get food cost % for a menu item
 *   log_waste            — log a waste event
 *   get_waste_summary    — get waste summary for a period
 *   list_vendors         — list vendors
 *   create_purchase_order — create a PO for a vendor
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'culinaryops-mcp', version: '0.1.0' });

server.tool(
  'get_labor_summary',
  'Get labor cost summary for a date range. [stub]',
  {
    user_id:    z.string().uuid(),
    date_from:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    date_to:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  },
  async ({ date_from, date_to }) => ({
    content: [{ type: 'text', text: `[stub] Labor summary ${date_from} → ${date_to} — wire to Supabase in next sprint.` }],
  })
);

server.tool(
  'get_food_cost',
  'Get food cost % for a menu item. [stub]',
  {
    user_id: z.string().uuid(),
    item_id: z.string().uuid(),
  },
  async ({ item_id }) => ({
    content: [{ type: 'text', text: `[stub] Food cost for item ${item_id} — wire to Supabase in next sprint.` }],
  })
);

server.tool(
  'log_waste',
  'Log a waste event. [stub]',
  {
    user_id:    z.string().uuid(),
    ingredient: z.string(),
    quantity:   z.number().positive(),
    reason:     z.enum(['spoilage', 'trim', 'overcook', 'drop', 'expired', 'other']),
  },
  async ({ ingredient, quantity, reason }) => ({
    content: [{ type: 'text', text: `[stub] Logged ${quantity}g waste for "${ingredient}" (${reason}) — wire to Supabase in next sprint.` }],
  })
);

server.tool(
  'get_waste_summary',
  'Get waste summary for a period. [stub]',
  {
    user_id:   z.string().uuid(),
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    date_to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  },
  async ({ date_from, date_to }) => ({
    content: [{ type: 'text', text: `[stub] Waste summary ${date_from} → ${date_to} — wire to Supabase in next sprint.` }],
  })
);

server.tool(
  'list_vendors',
  'List vendors for the user. [stub]',
  { user_id: z.string().uuid() },
  async () => ({
    content: [{ type: 'text', text: '[stub] Vendor list — wire to Supabase in next sprint.' }],
  })
);

server.tool(
  'create_purchase_order',
  'Create a purchase order for a vendor. [stub]',
  {
    user_id:   z.string().uuid(),
    vendor_id: z.string().uuid(),
    items:     z.array(z.object({ name: z.string(), quantity: z.number(), unit: z.string() })),
  },
  async ({ vendor_id, items }) => ({
    content: [{ type: 'text', text: `[stub] PO for vendor ${vendor_id} (${items.length} line items) — wire to Supabase in next sprint.` }],
  })
);

const transport = new StdioServerTransport();
await server.connect(transport);
