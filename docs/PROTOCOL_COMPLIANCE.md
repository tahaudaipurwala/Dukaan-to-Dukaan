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
- Applicable specification profile: Worldwide Agentic Web MVP (manifest linking protocol `nsdeploy-link/v1`; MCP protocol `nsdeploy-agent-mcp/v1`; verified in cloned repo docs/worldwide_agentic_web_mvp_spec.md and manifest)
- Repository commit SHA (latest inspected): 588a6b150af31d513a3a8df1be2349d51eabeb58
- Repository commit SHA (challenge-start snapshot): same clone inspected at Milestone 1 (verify Devpost rules before final submission)
- Relevant starter examples:
  - Agentified pizza:  examples\marrow_point_pizza_agentified  (network: little_oven_pizza, front_man: little_oven_assistant)
  - Agentified guesthouse: examples\guesthouse_agentified      (network: tidewhistle_guesthouse, front_man: tidewhistle_assistant)
  - Agentified harbor: examples\harbor_tours_agentified        (network: marrow_point_harbor_tours)
  - Deployment builder: examples\build_marrow_point_deployment.mjs
  - Deployment notes:   examples\marrow_point_deployment.md
- Browser runtime version / source revision: Vendored per-site runtime/ directory (e.g. runtime/action-bridge.js), loaded directly in visitor browser; verified HTTP 200 during check_partner run at SHA 588a6b1.
- Differences between challenge-start snapshot and latest repo: None observed for MVP artifacts; pin at SHA 588a6b150af31d513a3a8df1be2349d51eabeb58 for build.

## 3. Mandatory Architectural Rules (Locked from Master Prompt)
- Published artifacts must follow official templates: agent-manifest.json, compiled .network.json (from HOCON via skills/agentify-website/scripts/build_network.mjs), and links.json.
- .well-known/nsdeploy/ discovery metadata is optional and does not replace the root manifest or declared network definition.
- Custom protocol substitutes are prohibited as public protocol replacements:
  /.well-known/agent-manifest.json, custom capabilities array, custom TASK_REQUEST/COUNTER_OFFER/RESERVE_ORDER envelopes, custom hidden-iframe RPC, custom trust signature field.
- Browser-native peer execution: a caller browser instantiates the peer declarative network using the caller inference configuration and policy.
- Cross-origin human consent: identify external destination, state purpose, obtain visitor approval, enforce peer-origin allowlists, preserve confirmation windows for irreversible writes.

## 4. Verified Public Artifacts & Action Bridge Mapping
Observed from live `little_oven_pizza` example (SHA 588a6b1):
- agent-manifest.json fields verified:
  - brand, networks[] (name, front_man, hocon, description, tags, sample_queries)
  - llm_router (base_url: https://api.otari.ai/api/v1, mock: false, byok_router)
  - allowed_peers[] (explicit origin allowlist; no wildcard)
  - peer_policy (mode: "closed", deny_origins[], note)
  - agent_mcp (protocol: nsdeploy-agent-mcp/v1, network, front_man, available: false for static bundle)
  - linking (protocol: nsdeploy-link/v1, exports[], imports[], link_updates.mode: "browser-local")
  - deployment (mode: static, self_contained_runtime: true, browser_mock: false, direct_byok: true)
  - actions (version: 1, module: ./site-actions.js, bridge: ./bridge/action-bridge.html, agentTools[])
- HOCON build pipeline verified: skills/agentify-website/scripts/build_network.mjs <site>/<network>.hocon --manifest <site>/agent-manifest.json
- site-actions.js and shared bridge conventions verified:
  - site-actions.js loaded by site; bridge/action-bridge.html + bridge/bridge-actions.js + bridge/agent-manifest.json + runtime/action-bridge.js all HTTP 200
  - partner actions run in hidden frame on partner origin; bridge-actions.js filters by callerOrigins, actions.agentTools, and per-agent tools list
- Peer-network linking verified:
  - links.json: {"version": 1, "networks": {"little_oven_pizza": {}}}
  - cross-site links in network manifest (allowed_peers + tools) resolved by check_partner.mjs
- Human-consent / write-confirmation runtime behaviour verified:
  - peer_policy.mode = "closed"; external peer calls require visitor consent; partner calls ask visitor first
  - model config observed: alibaba/qwen3.8-flash, max_steps 12, router https://api.otari.ai/api/v1

## 5. Official Conformance Commands (Recorded from Local Verification)
Node.js >= 22 (tested v24.14.1) + Chrome installed.
- Serve local example:
  node skills/agentify-website/scripts/serve_site.mjs examples/marrow_point_pizza_agentified --host ::1 --port 8083
- Partner check (pizza <- guesthouse):
  node skills/agentify-website/scripts/check_partner.mjs http://[::1]:8083/little_oven_pizza --origin http://127.0.0.1:8080
  Result: OK (all manifest/network/links/bridge/runtime reads HTTP 200)
- Partner check (guesthouse <- pizza):
  node skills/agentify-website/scripts/check_partner.mjs http://127.0.0.1:8080/tidewhistle_guesthouse --origin http://[::1]:8083
  Result: OK
- Build network from HOCON:
  node skills/agentify-website/scripts/build_network.mjs <network.hocon> --manifest <agent-manifest.json>
