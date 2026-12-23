# Protocol Compliance Ledger - Dukaan-to-Dukaan

## 1. Official Primary Sources
- Starter repo: https://github.com/cognizant-ai-labs/agentic-web
- MVP specification: https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md
- Agentify skill: https://github.com/cognizant-ai-labs/agentic-web/tree/main/skills/agentify-website
- Examples: https://github.com/cognizant-ai-labs/agentic-web/tree/main/examples
- Hackathon: https://cognizant-agenticweb.devpost.com/
- Rules: https://cognizant-agenticweb.devpost.com/rules
- Otari docs: https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/providers/otari.md

## 2. Verified Repository Snapshot
- Repository commit SHA (inspected): 588a6b150af31d513a3a8df1be2349d51eabeb58
- Repository commit SHA (challenge-start snapshot): to be confirmed on Devpost rules page before submission
- Specification profile: worldwide agentic web MVP; live observed linking protocol `nsdeploy-link/v1`, MCP protocol `nsdeploy-agent-mcp/v1`
- Relevant starter examples:
  - Raw pizza:        examples\marrow_point_pizza
  - Agentified pizza: examples\marrow_point_pizza_agentified
  - Agentified guesthouse: examples\guesthouse_agentified
  - Agentified harbor tours: examples\harbor_tours_agentified
  - Deployment build: examples\build_marrow_point_deployment.mjs
- Verified official scripts (cloned paths):
  - skills/agentify-website/scripts/serve_site.mjs
  - skills/agentify-website/scripts/check_partner.mjs
  - skills/agentify-website/scripts/build_network.mjs

## 3. Observed Public Artifact Schemas (Live from pizza example)
- agent-manifest.json fields observed:
  - brand
  - networks[]: name, front_man, hocon (compiled .network.json path), description, tags, sample_queries
  - llm_router: base_url (https://api.otari.ai/api/v1), mock, byok_router
  - allowed_peers[]: exact allowed peer origin URLs
  - peer_policy: mode ("closed"), deny_origins[], note
  - agent_mcp: protocol ("nsdeploy-agent-mcp/v1"), network, front_man, available, reason
  - theme: primary
  - linking: protocol ("nsdeploy-link/v1"), exports[], imports[], link_updates.mode ("browser-local")
  - deployment: mode ("static"), self_contained_runtime, browser_mock, direct_byok, direct_mcp_requires_cors, public_mcp_facade
  - actions: version (1), module ("./site-actions.js"), bridge ("./bridge/action-bridge.html"), agentTools[]
- Compiled network file: <network>.network.json contains metadata (description, sample_queries) and compiled agent graph.
- links.json shape observed: {"version":1,"networks":{"<network>":{}}}
- Bridge surface observed: bridge/action-bridge.html, runtime/action-bridge.js, bridge/agent-manifest.json, bridge/bridge-actions.js with callerOrigins allowlisting.
- Example model config observed: alibaba/qwen3.8-flash, max_steps 12.

## 4. Mandatory Architectural Rules (Locked from Master Prompt)
- Published artifacts must follow official templates: agent-manifest.json, compiled .network.json (from HOCON), and links.json.
- .well-known/nsdeploy/ discovery metadata is optional and does not replace the root manifest or declared network definition.
- Custom protocol substitutes are prohibited as public protocol replacements:
  /.well-known/agent-manifest.json, custom capabilities array, custom TASK_REQUEST/COUNTER_OFFER/RESERVE_ORDER envelopes, custom hidden-iframe RPC, custom trust signature field.
- Browser-native peer execution: a caller browser instantiates the peer declarative network using the caller inference configuration and policy.
- Cross-origin human consent: identify external destination, state purpose, obtain visitor approval, enforce peer-origin allowlists, preserve confirmation windows for irreversible writes.

## 5. Phase 0/1 Verification Evidence
- check-env.ps1 exit code: 0
  - Node.js v24.14.1, npm 11.11.0, Git 2.53.0.windows.3, Chrome at C:\Program Files\Google\Chrome\Application\chrome.exe
- Three official examples served simultaneously on distinct origins:
  - http://[::1]:8083/ (Little Oven Pizza)
  - http://127.0.0.1:8080/ (Tidewhistle Guesthouse)
  - http://localhost:8081/ (Marrow Point Harbor Tours)
- check_partner.mjs verified in both directions:
  - OK: http://[::1]:8083/little_oven_pizza can be called from http://127.0.0.1:8080.
  - OK: http://127.0.0.1:8080/tidewhistle_guesthouse can be called from http://[::1]:8083.
- All public files returned HTTP 200: agent-manifest.json, <network>.network.json, links.json, bridge/action-bridge.html, runtime/action-bridge.js, bridge/agent-manifest.json, bridge/bridge-actions.js.

## 6. Official Conformance Commands (To Run in Phase 10 on Our Own Sites)
- node skills/agentify-website/scripts/build_network.mjs --check
- node skills/agentify-website/scripts/serve_site.mjs <site folder> --host <host> --port <port>
- node skills/agentify-website/scripts/check_partner.mjs <partner network URL> --origin <caller origin>

## Phase 4a Evidence (Wholesaler Agentification)
- Agentified artifacts built for both profiles:
  - wholesaler_alpha: http://localhost:4174/wholesaler_alpha
  - wholesaler_beta: http://[::1]:4175/wholesaler_beta
- build_network.mjs --manifest generated: <network>.network.json, agent-mcp.json, .well-known/nsdeploy.json, .well-known/nsdeploy-agent.json, bridge/action-bridge.html, bridge/agent-manifest.json.
- build_network.mjs --check: OK: these files are up to date (both profiles).
- check_partner.mjs OK from retail origin http://127.0.0.1:4173 to both suppliers.
- Bridge callerOrigins restricted to http://127.0.0.1:4173; no "*" wildcard.
- Spec gap noted: under the patched reference runtime, read/write actions execute immediately without confirmation dialog; only irreversible (reserve_order) prompts confirmation. Per spec §3.1, runtimes should confirm writes first; logged honestly as a runtime gap, not a project deviation.
- Runtime files copied verbatim from external/agentic-web-reference/skills/agentify-website/runtime/ without modification.

## Phase 4b Conformance Result (Full Page + Files, Local)
Command run for each supplier:
  node external/agentic-web-reference/conformance/check_site.mjs <url> --local-site

Alpha (http://localhost:4174/wholesaler_alpha): Result PASS
Beta  (http://[::1]:4175/wholesaler_beta):    Result PASS

Rule outcomes (both):
- PASS: S1, M1, M2, M3, M4, M5, L1, N1-N12, F1, R1, P1, P3, P5, P6
- WARN: S2 (http on localhost; expected for local testing, published site must use https)
- INFO: P2 (real Otari model request skipped because CONFORMANCE_OTARI_API_KEY was not set)
- INFO: P4 (reserve_order is marked irreversible; pre-dialog checkReservation refused the checker synthetic call with stale expectedVersion before any dialog opened; nothing was sent)

Page check drove both pages with the reference runtime layout, typed a stand-in key in AI model settings, observed 9 scripted model requests, and confirmed website_check_availability, website_get_catalogue, website_generate_bulk_quote, website_evaluate_counter_offer, website_get_order_status, and website_reserve_order were offered to the front agent.

## Phase 5 Conformance Result (Retail Kirana Hub + 3-node check)

Three nodes served simultaneously on distinct loopback hostnames:
- http://127.0.0.1:4173 (Retail Kirana Hub, kirana_retailer)
- http://localhost:4174 (Wholesaler Alpha, wholesaler_alpha)
- http://[::1]:4175 (Wholesaler Beta, wholesaler_beta)

Partner link verification (check_partner.mjs) from retailer origin http://127.0.0.1:4173:
- Wholesaler Alpha: OK — bridge exposes get_catalogue, check_availability, generate_bulk_quote, evaluate_counter_offer (read/preview only)
- Wholesaler Beta: OK — same four read/preview actions
- Retailer self-check: OK — "Its bridge shares no actions" (private inventory never executes in third-party frames)
- allowed_peers on retailer manifest lists exactly the two supplier origins; link_labels maps them in kirana_retailer.hocon.

Files-only conformance (check_site.mjs --files-only):
- Retailer: 20/20 file rules PASS (S1, M1-M5, L1, N1-N12, F1, R1)
- Alpha:    20/20 file rules PASS
- Beta:     20/20 file rules PASS
- S2 https WARN on localhost (expected); published site must use https.

Full page conformance (check_site.mjs --local-site) for Retailer:
- Result: PASS
- P1 page.runs PASS — 12 model requests, agent ran tools
- P3 page.grounded PASS — website_get_purchase_order_status offered, called, result returned
- P5 page.partner PASS — "The page asked before it contacted wholesaler_alpha. The check said no, and the page sent it nothing."
- P6 page.key PASS — visitor key sent only to api.otari.ai
- P2 INFO — real Otari model request skipped (no CONFORMANCE_OTARI_API_KEY in env)
- P4 INFO — approve_purchase_order marked irreversible; pre-dialog checkPurchaseOrderApproval refused checker synthetic stale-version call; nothing was sent

Phase 9 boundary update: supplier bridges expose read/quote/counter-offer preview actions in a hidden iframe plus a human-confirmed cross-origin reserve_order write window (bridge/write-window.js) running on the supplier's own origin against live IndexedDB inventory. Retailer approve_purchase_order records a human-approved local PO with SHA-256 digest and keeps the winning supplier's direct page link available if popups are blocked.

## Phase 6 Compliance Matrix

Upstream reference commit: 588a6b150af31d513a3a8df1be2349d51eabeb58 (cognizant-ai-labs/agentic-web)
Protocol identifiers: nsdeploy-link/v1, nsdeploy-agent-mcp/v1, .well-known/nsdeploy.json, .well-known/nsdeploy-agent.json
Default router & model: https://api.otari.ai/api/v1 with alibaba/qwen3.8-flash
Devpost rules deadline: January 11, 2027 at 16:00 UTC (8:00 AM PST / 9:30 PM IST) — verified from https://cognizant-agenticweb.devpost.com/rules

### Origin Topology & Cookie Isolation (production HTTPS on Netlify)
- Retail Kirana Hub: https://d2d-kirana-hub.netlify.app — network https://d2d-kirana-hub.netlify.app/kirana_retailer — allowed_peers: [https://d2d-wholesaler-alpha.netlify.app, https://d2d-wholesaler-beta.netlify.app] — bridge: none (private inventory not shared)
- Wholesaler Alpha: https://d2d-wholesaler-alpha.netlify.app — network https://d2d-wholesaler-alpha.netlify.app/wholesaler_alpha — allowed_peers: [] — bridge: read/quote preview + human-confirmed reserve_order window for https://d2d-kirana-hub.netlify.app
- Wholesaler Beta: https://d2d-wholesaler-beta.netlify.app — network https://d2d-wholesaler-beta.netlify.app/wholesaler_beta — allowed_peers: [] — bridge: read/quote preview + human-confirmed reserve_order window for https://d2d-kirana-hub.netlify.app
Three distinct hostnames are mandatory because BYOK cookies are scoped per hostname across ports. Production must use three distinct HTTPS origins.

### Action & Effect Scope
Supplier site actions (Alpha & Beta): get_catalogue (read), check_availability (read), generate_bulk_quote (write), evaluate_counter_offer (write), reserve_order (irreversible), get_order_status (read, local-only).
Supplier bridge actions (cross-origin): get_catalogue, check_availability, generate_bulk_quote, evaluate_counter_offer (read/preview in hidden iframe), plus reserve_order (effect "irreversible", opens bridge/write-window.js confirmation window on the supplier's own origin). get_order_status remains local-only on the supplier site.
Retail Kirana site actions: get_store_state (read), update_inventory_stock (write), compute_restock_plan (read), record_supplier_quote (write), compare_supplier_quotes (read), approve_purchase_order (irreversible), get_purchase_order_status (read). No retailer bridge actions.

### Documented Spec Gaps & Scope Boundaries
1. Write-action confirmation gap (Spec §3.1): the unmodified patched runtime executes read and write actions immediately without a confirmation dialog; only irreversible actions prompt. Therefore reserve_order and approve_purchase_order are marked irreversible; draft/evaluation actions remain reversible write locally.
2. Cross-origin reserve_order confirmation window (Phase 9): read/quote actions run in a hidden iframe, while reserve_order opens bridge/write-window.js directly on the supplier's own origin so the buyer inspects live IndexedDB stock and INR totals and enters contact/delivery details locally (never passed through chat). The direct supplier page URL remains available on PO receipts if popups are blocked.
3. Static bundle MCP facade: agent_mcp.available is false (public_mcp_facade false) because all three nodes are static bundles with no hosted backend.
4. Unsupported real-world capabilities: no UPI/card/bank payments, GST e-invoices, credit/EMI, live delivery tracking, order cancel/amend, or SMS/email/WhatsApp dispatch. Assistants refuse these explicitly.
5. Unmodified runtime rule: runtime/ is copied verbatim from external/agentic-web-reference/skills/agentify-website/runtime/ and verified via SHA-256 parity in scripts/verify-phase6.mjs.

### Phase 6 Verification Script
- scripts/verify-phase6.mjs (static conformance + optional --live); npm run verify:phase6 / npm run verify:phase6:live
- scripts/configure-https-origins.mjs (HTTPS origin rewriter with --dry-run / --write)

### Phase 6 Verification Result
Summary: 90 passed, 0 failed (npm run verify:phase6:live, 2026-12-22)

