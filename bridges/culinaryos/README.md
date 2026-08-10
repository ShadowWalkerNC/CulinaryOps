# CulinaryOS hub bridge (apply in CulinaryOS repo)

This folder is a **drop-in patch** for [ShadowWalkerNC/CulinaryOS](https://github.com/ShadowWalkerNC/CulinaryOS).
The CulinaryOps cloud agent cannot push to that repo (403), so apply these files there (or open a PR manually).

## Why this is needed

CulinaryOS currently treats “CulinaryOps” as:

- `extensions/culinaryops/` → “central dashboard / UI hub”
- `mcp/culinary-os-server.ts` → server name **`culinaryos-mcp`** (core OS tools)

The real CulinaryOps satellite is **labor / food-cost / vendors / waste** and speaks as **`culinaryops-mcp`**.
Without this bridge, the hub never lists those tools.

## Apply (fastest)

From a **CulinaryOS** checkout on a feature branch:

```bash
# One-shot patch (preferred)
curl -fsSL https://raw.githubusercontent.com/ShadowWalkerNC/CulinaryOps/main/bridges/culinaryos/culinaryos-bridge.patch \
  | git am

# Or from a local CulinaryOps clone:
git -C /path/to/CulinaryOS am /path/to/CulinaryOps/bridges/culinaryos/culinaryos-bridge.patch
```

### Manual copy (equivalent)

```bash
# 1. Replace the extension manifest
cp /path/to/CulinaryOps/bridges/culinaryos/extensions/culinaryops/culinaryos_extension.json \
   extensions/culinaryops/culinaryos_extension.json

# 2. Add the hub MCP server
cp /path/to/CulinaryOps/bridges/culinaryos/mcp/src/culinaryops-server.ts \
   mcp/src/culinaryops-server.ts

# 3. Add empirical tests
cp /path/to/CulinaryOps/bridges/culinaryos/tests/empirical/step3_culinaryops_mcp.test.ts \
   tests/empirical/step3_culinaryops_mcp.test.ts
```

### `mcp/package.json` — add scripts

```json
"start-culinaryops": "node dist/src/culinaryops-server.js",
"dev-culinaryops": "node --import tsx src/culinaryops-server.ts"
```

(Adjust the dist path if your `mcp/tsconfig` flattens differently — match how `start-prep` resolves.)

### Claude Desktop / hub config snippet

```json
{
  "mcpServers": {
    "culinaryops": {
      "command": "node",
      "args": ["mcp/dist/src/culinaryops-server.js"]
    }
  }
}
```

**Preferred (live satellite):** point at the CulinaryOps repo build instead:

```json
{
  "mcpServers": {
    "culinaryops": {
      "command": "node",
      "args": ["/absolute/path/to/CulinaryOps/mcp/culinaryops-mcp/dist/index.js"],
      "env": { "CULINARYOPS_DEMO": "1" }
    }
  }
}
```

### README constellation correction

Replace the CulinaryOps bullet that says “POS terminal engine…” with:

> **CulinaryOps** → Labor scheduling, food-cost %, vendor POs, waste logging (`culinaryops-mcp`).

Keep `culinary-os-server.ts` / `culinaryos-mcp` as the **core OS** tool surface — do not rename it to CulinaryOps.

## Verify

```bash
pnpm --filter culinaryos-mcp-servers build
node mcp/dist/src/culinaryops-server.js
# In another terminal / MCP inspector: tools/list should include get_labor_summary, log_waste, …
```
