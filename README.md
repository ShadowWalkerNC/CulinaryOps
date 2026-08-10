# CulinaryOps

> AI-powered restaurant operations platform — part of the **CulinaryOS Ecosystem**.

CulinaryOps handles the operational side of running a restaurant kitchen:

| Module | Description |
|--------|-------------|
| `labor` | Shift scheduling, labor-cost tracking, clock-in/out |
| `food-cost` | Recipe costing, actual vs. theoretical cost, variance alerts |
| `vendor` | Vendor catalog, purchase orders, invoice matching |
| `waste` | Waste logging, trend analysis, reduction recommendations |

## Stack

- **Monorepo**: Turborepo + pnpm workspaces
- **Backend**: Supabase (Postgres + RLS + RPC)
- **Web**: React 18 + Vite + TailwindCSS (dark theme)
- **Auth**: Supabase magic link (shared auth with KitchenKit)
- **MCP**: `culinaryops-mcp` — AI tool server for CulinaryOS hub

## Ecosystem

```
CulinaryOS AI hub
  ├──▶ recipe-mcp / prep-mcp   [KitchenKit]
  └──▶ culinaryops-mcp         [CulinaryOps]  ← this repo
```

Extension contract: [`culinaryos_extension.json`](./culinaryos_extension.json)  
MCP docs: [`mcp/README.md`](./mcp/README.md)  
Hub drop-ins (apply in CulinaryOS): [`bridges/culinaryos/`](./bridges/culinaryos/)

> CulinaryOS’s in-repo `culinaryos-mcp` (`mcp/culinary-os-server.ts`) is the **core OS** tool surface.  
> This repo’s **`culinaryops-mcp`** is the operations satellite (labor · food-cost · vendor · waste).

## Quick Start

```bash
pnpm install
pnpm build
pnpm dev
```

Copy `.env.example` → `.env` and fill in your Supabase credentials.

Apply `supabase/schema.sql` (new projects) or `supabase/migrations/20260326_security_hardening.sql` (existing DBs).

### MCP auth

`culinaryops-mcp` never accepts a caller-supplied `user_id` (prevents IDOR). Configure one of:

1. **Preferred (RLS):** `SUPABASE_URL` + `SUPABASE_ANON_KEY` + `SUPABASE_ACCESS_TOKEN`
2. **Fallback:** `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `CULINARYOPS_USER_ID` (hard-bound identity)

## Roadmap

- [x] Monorepo scaffold
- [x] Supabase schema — all four modules (+ RLS hardening)
- [x] Web UI — dashboard + module pages
- [x] Auth integration (Supabase magic link)
- [x] `culinaryops-mcp` server (identity-bound + demo mode for hub discovery)
- [x] CulinaryOS extension contract (`culinaryos_extension.json` + hub bridge drop-ins)
- [ ] CulinaryOS repo merge of `bridges/culinaryos/` (requires push access on CulinaryOS)
- [ ] Multi-location / org tenancy
