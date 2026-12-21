# Project Status - Dukaan-to-Dukaan

## Current State
- Active phase: Phase 11 (HTTPS deployment) - ready to start
- Optional pending: Phase 7 (Judge Mode / split-screen demo), Phase 10 (live BYOK walkthrough for recording)

## Phase Tracker
| Phase | Description | Status | Evidence |
| :--- | :--- | :--- | :--- |
| 0 | Official research & compliance | COMPLETED | SHA 588a6b150af31d513a3a8df1be2349d51eabeb58 |
| 1 | Windows 11 environment | COMPLETED | check-env.ps1 exit 0 |
| 2 | Shared commerce domain | COMPLETED | 8/8 tests pass |
| 3 | Wholesaler app ALPHA/BETA | COMPLETED | 12/12 tests; Chrome verified |
| 4a | Agentify wholesaler (protocol layer) | COMPLETED | build_network --check OK; check_partner OK |
| 4b | Visible chat UI wiring | COMPLETED | check_site --local-site PASS both |
| 5 | Retail shop dashboard + agentify | COMPLETED | 3/3 tests; 3-node conformance PASS |
| 6 | Verification, compliance docs, HTTPS readiness | COMPLETED | static 84/84 PASS; live 90/90 PASS |
| 7 | Judge Mode / split-screen demo | NOT STARTED | optional |
| 10 | Live BYOK walkthrough for demo | PARTIAL | static conformance PASS; real-model walkthrough pending |
| 11 | Deploy 3 public HTTPS sites | NOT STARTED | Next |
| 12 | Video, screenshots & submission | NOT STARTED | - |

## Phase 6 Evidence
- scripts/verify-phase6.mjs: 84 static PASS + 6 live PASS = 90/90 (0 failed)
- Static checks per site: required artifacts present, runtime/ SHA-256 parity vs upstream (39 files), build_network --check, schema allowlist, irreversible effects confirmed, bridge boundary and callerOrigins, bridge-core.js smoke tests
- Live checks (with all 3 loopback servers running):
  - check_partner.mjs OK for retailer + both suppliers from retailer origin
  - check_site.mjs --local-site Result: PASS for all 3 sites (P1, P3, P5, P6 PASS; P2, P4 INFO as expected without CONFORMANCE_OTARI_API_KEY)
- scripts/configure-https-origins.mjs: dry-run safe HTTPS origin rewriter (ready for Phase 11)
- docs/PROTOCOL_COMPLIANCE.md: Phase 6 Compliance Matrix appended; TBD filled with real 90/90 summary

## Known Limitations (carried from Phase 5)
- Static browser-local state per origin; no cross-origin database.
- S2 https WARN on localhost; public deployment (Phase 11) will use HTTPS.
- P2 real Otari model request skipped in conformance unless CONFORMANCE_OTARI_API_KEY is set; live model walkthrough for the recording is done manually via AI model settings with any working provider.
- P4 INFO: pre-dialog stale-version guard refused checker synthetic approve_purchase_order call before dialog opened — safe behaviour, no irreversible write occurred.
