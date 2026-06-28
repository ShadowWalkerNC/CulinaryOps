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
pnpm dev
```

Copy `.env.example` → `.env` and fill in your Supabase credentials.

## Roadmap

- [x] Monorepo scaffold
- [ ] Supabase schema — all four modules
- [ ] Web UI — dashboard + module pages
- [ ] Auth integration (shared with KitchenKit)
- [ ] `culinaryops-mcp` server
- [ ] CulinaryOS AI hub integration
