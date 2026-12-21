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
