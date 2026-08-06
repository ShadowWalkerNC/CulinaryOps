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
CulinaryOS Hub
  ├──▶ KitchenKit    — recipe scaling + shift prep
  └──▶ CulinaryOps   — labor · food-cost · vendor · waste
```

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
- [x] `culinaryops-mcp` server (identity-bound)
- [ ] CulinaryOS AI hub integration
- [ ] Multi-location / org tenancy
