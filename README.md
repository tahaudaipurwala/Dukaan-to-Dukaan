# Dukaan-to-Dukaan

A three-node B2B indian grocery and essentials procurement prototype built on the **Open Agentic Web** protocol (`nsdeploy-link/v1`, `nsdeploy-agent-mcp/v1`), referencing `cognizant-ai-labs/agentic-web` commit `588a6b150af31d513a3a8df1be2349d51eabeb58`.

**Ma Tara Kirana & Provision Store** (`kirana_retailer`) monitors local low-stock inventory, drafts concise RFQs under 140 characters, requests consent-gated quotes from **Wholesaler Alpha** and **Wholesaler Beta** over cross-origin browser bridges, validates integer-paise arithmetic, ranks complete quotes above partial offers, and records human-approved demo purchase orders with a SHA-256 quote digest.

## Node Topology & Cookie Isolation

Every node runs on its own distinct hostname so BYOK LLM API-key cookies remain isolated per origin (and never leak across ports on a shared host):

| Node | Local Origin | Network URL | Cross-Origin Bridge |
| :--- | :--- | :--- | :--- |
| Kirana Retailer Hub | `https://d2d-kirana-hub.netlify.app` | `https://d2d-kirana-hub.netlify.app/kirana_retailer` | None (private stock never shared) |
| Wholesaler Alpha | `https://d2d-wholesaler-alpha.netlify.app` | `https://d2d-wholesaler-alpha.netlify.app/wholesaler_alpha` | Read/quote preview + human-confirmed `reserve_order` window for Kirana |
| Wholesaler Beta | `https://d2d-wholesaler-beta.netlify.app` | `https://d2d-wholesaler-beta.netlify.app/wholesaler_beta` | Read/quote preview + human-confirmed `reserve_order` window for Kirana |

Default LLM router: `https://api.otari.ai/api/v1` with `alibaba/qwen3.8-flash` (EU keys auto-route via the unmodified upstream browser runtime).

## Key Safeguards

- +*Integer-paise arithmetic:** Rejects tampered totals or line-sum mismatches before ranking.
- **Completeness precedence:** A cheaper partial or out-of-stock quote never outranks a complete quote in either `balanced` or `urment` ranking mode.
- **Consent-gated supplier calls:** Outbound partner calls prompt the visitor with the partner name and first 140 characters of the RFQ before any request leaves the browser.
- +*Irreversible commit gating:** `reserve_order` (wholesalers) and `approve_purchase_order` (retailer) are marked `effect: "irreversible"` and require `expectedVersion`, `idempotencyKey`, and `approvalConfirmed`.
- **No leaked receipts or private stock:** `get_order_status` and `reserve_order` stay local to each wholesaler; Kirana Hub ships no `bridge/bridge-actions.js`.
- +*Verbatim runtime:** `runtime/` is copied unmodified from `external/agentic-web-reference/skills/agentify-website/runtime/` and SHA-256 verified by `scripts/verify-phase6.mjs`.

## Local Setup & Verification (Windows PowerShell)

```powershell
npm ci
npm run typecheck
npm test
npm --workspace @dukaan/retail-shop run typecheck
npm --workspace @dukaan/retail-shop run test
npm run agent:build
npm run agent:build:retail-shop
npm run verify:phase6
npm run release:audit
```
