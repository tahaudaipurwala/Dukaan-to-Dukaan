# Dukaan-to-Dukaan — Hackathon Submission Kit

## 1. Pitch Thesis (Why Open Agentic Web Beats Closed B2B Aggregators)

Independent Indian kirana shops currently lose margin and autonomy inside closed B2B aggregator apps that bundle pricing, inventory, and discovery under one roof. **Dukaan-to-Dukaan** shows the open alternative: Ma Tara Kirana Store and two independent wholesalers each host their own static agentified site on separate origins, keep full control of their own stock and pricing rules, and negotiate consent-gated bulk quotes directly in the browser with zero platform lock-in.

## 2. Official Directory PR Entry

Open a PR against `cognizant-ai-labs/agentic-web` adding a section to `docs/agentic_websites.md` with the three live HTTPS sites once deployed:

| Site | Network | Description | Key Safety Feature |
| :--- | :--- | :--- | :--- |
| Dukaan-to-Dukaan — Kirana Retailer Hub | `kirana_retailer` | Low-stock trigger, <140-char consent-gated RFQs to Wholesaler Alpha & Beta, integer-paise quote verification, and SHA-256 PO approvals | Complete quotes always beat partial offers; no private stock exposed on bridge |
| Dukaan-to-Dukaan — Wholesaler Alpha | `wholesaler_alpha` | Independent wholesale grocery supplier with bulk tier pricing and 1-round margin-floor counter-offers | Read/quote preview + human-confirmed `reserve_order` window restricted to Kirana origin; receipts stay local |
| Dukaan-to-Dukaan — Wholesaler Beta | `wholesaler_beta` | Independent wholesale supplier competing on fast dispatch ETA and tier discounts | Distinct origin isolates BYOK cookies; explicit `irreversible` `write-window.js` confirmation on supplier origin |

*(Reusable community CLI: `tools/oaw-audit/` — zero-dependency MIT-licensed Open Agentic Web bundle/bridge/CSP auditor.)*

## 3. Mozilla Otari Feedback

> Requiring the router `base_url` to end in `/api/v1` (rather than `/v1`) was a subtle setup detail that failed silently until we checked the upstream runtime, and omitting `max_tokens` from browser requests caused HTTP 400 errors on models like `alibaba/qwen3-14b` while `alibaba/qwen3.8-flash` succeeded cleanly. Clearer validation errors or model compatibility badges in the Otari dashboard would save first-time builders hours during integration.

## 4. Public YouTube Demo Script (Target: 1:48 — Strictly Under 2:00)

*Record live in Chrome with your own voice (no AI voice/video, no copyrighted background music).*

- **0:00–0:15 (Hook & Problem):** Open the live HTTPS Kirana Hub showing the 3D three-origin topology hero. *"Independent Indian kirana shops shouldn't be locked into one closed B2B app. Dukaan-to-Dukaan puts a kirana store and two competing wholesalers on three separate origins using the Open Agentic Web."*
- **0:15–0:32 (Protocol Visibility):** Point to the **Low-Stock Triggers** and **Protocol Trace Timeline** showing the live <140-char RFQ draft. Click demo prompt chip #2 to request quotes from Wholesaler Alpha and Beta.
- **0:32–0:55 (Consent Gate & Isolation):** Pause on the browser **consent card** showing the partner name and first 140 chars of the RFQ. Briefly flash the Chrome DevTools Network tab to prove zero cross-origin request leaves before clicking **Allow**. Show declining or completing the second supplier call cleanly.
- **0:55–1:18 (Deterministic Validation & Ranking):** Show quotes appearing in the table with **Paise checksum verified** green in the Protocol Trace. Toggle `Balanced` vs `Urgent` and point out the `COMPLETE` vs `PARTIAL` badges — proving a cheaper partial quote never beats a complete one.
- **1:18–1:38 (Irreversible Commit & Honest Refusal):** Trigger `reserve_order` → show the supplier-origin `write-window.js` confirmation popup reviewing live stock and INR totals locally (no personal details in chat) → confirm and show the SHA-256 receipt digest (plus local `approve_purchase_order` PO receipt). Show one fast prompt refusal (UPI payment / GST e-invoice) with zero OTP/card requests.
- **1:38–1:50 (Community Impact & Close):** Flash `tools/oaw-audit/` passing in terminal + `strict script-src 'self'` CSP header. *"Zero third-party scripts, strict origin isolation, and we extracted `oaw-audit` under MIT so any builder can verify their own agentified site. Repo and live links are below."*

## 5. Rubric Alignment Matrix

| Judging Criterion | Concrete Proof in Repo |
| :--- | :--- |
| **Technological Implementation** | Unmodified verbatim `runtime/`, 3 isolated hostnames, strict `script-src 'self'` CSP + zero third-party scripts, `oaw-audit` + `verify-phase6.mjs`, live Chrome `check_site.mjs` |
| **Design** | Isometric pure-CSS 3D origin diagram, 10-second **Protocol Trace Timeline**, tabular INR numerals, `COMPLETE` vs `PARTIAL` badges, one-click demo prompt chips |
| **Potential Impact** | Standalone MIT-licensed `tools/oaw-audit/` CLI, `docs/agentic_websites.md` PR draft, concrete Mozilla Otari feedback |
| **Quality of the Idea** | Open multi-supplier protocol tailored for independent Indian kirana stores with zero aggregator lock-in and consent-gated B2B RFQs |