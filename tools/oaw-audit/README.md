# oaw-audit

A zero-dependency Node.js 22+ CLI for auditing static **Open Agentic Web** (`nsdeploy-link/v1`) bundles before deployment. Extracted from **Dukaan-to-Dukaan** and released under the MIT License.

## Checks Performed

- Required discovery files (`.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `agent-manifest.json`, `links.json`, `*.network.json`, `bridge/`).
- Protocol identifiers (`nsdeploy-link/v1`, `nsdeploy-agent-mcp/v1`) and `/api/v1` router URL suffix.
- Distinct hostnames across `allowed_peers` to isolate BYOK API-key cookies.
- Strict JSON Schema allowlist (`depth <= 8`, `additionalProperties: false`, no `pattern`, valid `format`) on both `site-actions.js` and `bridge/bridge-actions.js`.
- Cross-origin bridge safety (`availability: "bridge"`, explicit `callerOrigins`, warns on wildcard `*` or unconfirmed `irreversible` bridge actions).
- `_headers` and `vercel.json` framing safety and strict `script-src` CSP protecting visitor BYOK cookies.

## Usage

Run from the repository root:

    node tools/oaw-audit/bin/oaw-audit.mjs --dir ./dist
    node tools/oaw-audit/bin/oaw-audit.mjs --dir ./dist-supplier --caller https://buyer.your-domain.in
    node tools/oaw-audit/bin/oaw-audit.mjs --dir ./dist-buyer --expect-no-bridge --json

Exits 0 when all checks pass (warnings allowed) and 1 on any failure.