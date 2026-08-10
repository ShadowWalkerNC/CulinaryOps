# CulinaryOps MCP

MCP server that exposes CulinaryOps operations tools to the **CulinaryOS AI hub** (and any MCP client).

| Server | Version | Tools |
|--------|---------|-------|
| `culinaryops-mcp` | 0.3.0 | `get_labor_summary` · `get_food_cost` · `log_waste` · `get_waste_summary` · `list_vendors` · `create_purchase_order` |

Extension contract: [`../../culinaryos_extension.json`](../../culinaryos_extension.json)  
Machine-readable hub manifest: [`culinaryops-mcp/culinaryos.mcp.json`](./culinaryops-mcp/culinaryos.mcp.json)

---

## CulinaryOS Integration

This satellite is intended to register beside KitchenKit:

```
CulinaryOS AI hub
  ├──▶ recipe-mcp / prep-mcp     [KitchenKit]
  └──▶ culinaryops-mcp           [CulinaryOps]  ← this server
```

**Important:** CulinaryOS’s in-repo `mcp/culinary-os-server.ts` (`culinaryos-mcp`) is the *core OS* tool surface (orders/inventory/recipes).  
This package is the *operations* satellite (`culinaryops-mcp`) — labor, food cost, vendors, waste. Different name, different tools.

### Claude Desktop / CulinaryOS hub config

```json
{
  "mcpServers": {
    "culinaryops": {
      "command": "node",
      "args": ["/absolute/path/to/CulinaryOps/mcp/culinaryops-mcp/dist/index.js"],
      "env": {
        "CULINARYOPS_DEMO": "1"
      }
    }
  }
}
```

Production (identity-bound, never pass `user_id` from tools):

```json
{
  "mcpServers": {
    "culinaryops": {
      "command": "node",
      "args": ["/absolute/path/to/CulinaryOps/mcp/culinaryops-mcp/dist/index.js"],
      "env": {
        "SUPABASE_URL": "https://YOUR.supabase.co",
        "SUPABASE_ANON_KEY": "…",
        "SUPABASE_ACCESS_TOKEN": "user-jwt"
      }
    }
  }
}
```

### Apply hub-side bridge files

This token cannot push to `ShadowWalkerNC/CulinaryOS`. Copy the drop-ins from:

`bridges/culinaryos/` → into a CulinaryOS checkout (see that folder’s README).

---

## Environment

| Mode | Variables |
|------|-----------|
| **Demo / hub discovery** | `CULINARYOPS_DEMO=1` (no Supabase; tools return sample payloads) |
| **Preferred (RLS)** | `SUPABASE_URL` + `SUPABASE_ANON_KEY` + `SUPABASE_ACCESS_TOKEN` |
| **Fallback** | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `CULINARYOPS_USER_ID` |

---

## Local run

```bash
pnpm --filter @culinaryops/culinaryops-mcp build
CULINARYOPS_DEMO=1 pnpm --filter @culinaryops/culinaryops-mcp start
```
