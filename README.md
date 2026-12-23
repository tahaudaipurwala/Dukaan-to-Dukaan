<div align="center">

# Dukaan-to-Dukaan

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=18&duration=2600&pause=1400&color=38BDF8&center=true&vCenter=true&width=880&height=42&lines=Zero-Backend+3-Origin+B2B+Procurement;Cookie-Isolated+BYOK+Agent+Networks;Integer-Paise+Quotes+%26+Deterministic+Ranking;Human-Confirmed+SHA-256+Reservations" alt="Dukaan-to-Dukaan value propositions" />

**Three-origin B2B procurement on the open agentic web — zero backend servers, strict BYOK cookie isolation, deterministic integer-paise pricing, and human-confirmed cross-origin order reservations.**

[![Node](https://img.shields.io/badge/node-%E2%89%A522.x-3c873a?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![React](https://img.shields.io/badge/React-18.3-61dafb?logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-6.4-646cff?logo=vite&logoColor=white)](https://vitejs.dev)
[![Protocol](https://img.shields.io/badge/protocol-nsdeploy--link%2Fv1-1d4ed8)](https://github.com/cognizant-ai-labs/agentic-web)
[![Conformance](https://img.shields.io/badge/conformance-84%2F84-047857)](#verification--testing)
[![Tests](https://img.shields.io/badge/tests-15%2F15-047857)](#verification--testing)
[![License](https://img.shields.io/badge/license-MIT-0f766e)](#license)

[Production Deployment](#live-production-deployment) · [Architecture](#system-architecture--data-flow) · [Quick Start](#local-setup--quick-start) · [Action Surface](#protocol--action-surface) · [Engineering Trade-offs](#engineering-deep-dive--trade-offs)

</div>

<p align="center">
  <img src="showcase/architecture-flow.svg" alt="Dukaan-to-Dukaan Live System Architecture" width="100%" />
</p>

---

## Live Production Deployment

Every node runs as an independent static HTTPS origin on Netlify with strict per-route CSP, CORS, and framing rules (live audit: **105/105 passed**).

| Node | Live HTTPS URL | Network Endpoint | Cross-Origin Bridge Scope |
| :--- | :--- | :--- | :--- |
| **Kirana Retailer Hub** | [d2d-kirana-hub.netlify.app](https://d2d-kirana-hub.netlify.app) | `/kirana_retailer` | None (private store inventory never shared) |
| **Wholesaler Alpha** | [d2d-wholesaler-alpha.netlify.app](https://d2d-wholesaler-alpha.netlify.app) | `/wholesaler_alpha` | Read/quote/counter-offer preview + human-confirmed `reserve_order` window |
| **Wholesaler Beta** | [d2d-wholesaler-beta.netlify.app](https://d2d-wholesaler-beta.netlify.app) | `/wholesaler_beta` | Read/quote/counter-offer preview + human-confirmed `reserve_order` window |
<!--
| Node | Live HTTPS URL | Network Endpoint | Cross-Origin Bridge Scope |
| :--- | :--- | :--- | :--- |
| **Kirana Retailer Hub** | `https://<retailer-url>` | `/kirana_retailer` | None (private store inventory never shared) |
| **Wholesaler Alpha** | `https://<alpha-url>` | `/wholesaler_alpha` | Read/quote/counter-offer preview + human-confirmed `reserve_order` window |
| **Wholesaler Beta** | `https://<beta-url>` | `/wholesaler_beta` | Read/quote/counter-offer preview + human-confirmed `reserve_order` window |
-->

**Default LLM router:** `https://api.otari.ai/api/v1` (`alibaba/qwen3.8-flash`, EU keys auto-route to `https://eu.api.otari.ai/api/v1`)

**Published discovery artifacts per site:** `agent-manifest.json` · `<network>.network.json` · `links.json` · `agent-mcp.json` · `.well-known/nsdeploy.json` · `.well-known/nsdeploy-agent.json` · `bridge/action-bridge.html` · `bridge/agent-manifest.json`

---

## Showcase

| Kirana Retailer Hub | Wholesaler Alpha | Wholesaler Beta |
| :---: | :---: | :---: |
| <img src="showcase/01-hero-topology.png" alt="Kirana Retailer Hub live deployment" width="100%" /> | <img src="showcase/02-consent-and-quote.png" alt="Wholesaler Alpha live deployment" width="100%" /> | <img src="showcase/03-write-window-reserve.png" alt="Wholesaler Beta live deployment" width="100%" /> |
| Three-origin procurement hub, live topology &amp; BYOK assistant | Standard bulk supplier (`36-48h`, deeper tiers, `reserve_order` window) | Express supplier (`6-10h`, live IndexedDB stock &amp; SHA-256 receipts) |

---

## The Problem, Solution & Impact

### Problem

Independent Indian kirana stores lose margin and control inside closed B2B aggregator apps that bundle pricing, inventory, discovery, and payment behind one vendor. Neighbourhood shopkeepers still check stock manually, call wholesalers, compare bulk prices on a notepad, and hope they have enough on hand — while larger retailers automate the same workflow end-to-end.

### Solution

**Dukaan-to-Dukaan** treats procurement as an **interoperable web capability**. Every wholesaler runs its own static, agentified site on its own HTTPS origin. Every participating retailer runs an agent that **discovers** those networks through the Open Agentic Web linking protocol, requests **consent-gated** bulk quotes, and **ranks** them deterministically — with the shopkeeper's approval gating every irreversible commit.

> The website belongs to the business. The agent represents the business. The shopkeeper retains control over purchases.

### Why This Isn't Just Another CRUD App

| Dimension | Dukaan-to-Dukaan |
| :--- | :--- |
| **Trust model** | Three distinct origins with **cookie-scoped BYOK key isolation** (hostname isolation, not port isolation) |
| **Consent gate** | Before a single byte leaves the browser, the visitor sees the partner origin + the first 140 characters of the RFQ |
| **Read vs irreversible split** | Safe reads/quotes/counter-offers run in a hidden cross-origin iframe. Irreversible `reserve_order` **never** runs silently — it opens a popup on the supplier's own origin |
| **Deterministic math** | All prices, discounts, and totals are computed in **integer paise** — never floating-point rupees |
| **Cryptographic receipts** | Every confirmed PO and reservation gets a deterministic SHA-256 digest over canonical JSON (`receiptDigestSha256`) |
| **Idempotency** | Both `approve_purchase_order` and `reserve_order` accept `idempotencyKey` + `expectedVersion` and replay receipt lookup on retry |
| **Tamper detection** | `validateSupplierQuote` recomputes every line total, subtotal, and discount in paise before allowing a peer quote to be ranked |
| **Honest scope** | Unsupported flows (UPI, GST, credit, live tracking, cancellations) are refused explicitly — never silently approximated |
| **Zero third-party JS** | Verified by `scripts/health-check-all.mjs` — no external `<script>` or `<link>` in any `dist/index.html` |

### Measurable Guarantees

| Property | Value | Where verified |
| :--- | :--- | :--- |
| Unit + integration tests | **15/15** (8 domain + 4 wholesaler + 3 retailer) | `npm test` |
| Static conformance checks | **84/84** | `npm run verify:phase6` |
| `oaw-audit` checks per bundle | **13/13** × 3 sites | `npm run audit:oaw` |
| Full health checks | **28/28** | `npm run health:all` |
| Upstream runtime files verified verbatim | **39/39** SHA-256 | `verify-phase6` |
| Money precision | 0 rounding errors (integer paise) | `packages/commerce-domain` tests |
| Reorder formula | `max(preferred, 2 × threshold − currentStock)` | `detectLowStockItems` tests |
| Counter-offer bounds | **1 round**, **1–5 pp**, bounded by margin floor | `evaluateCounterOffer` tests |

---

## System Architecture & Data Flow

### Three-Origin Topology

```mermaid
flowchart TB
    subgraph Retailer["Retailer Origin — 127.0.0.1:4173 (kirana_retailer)"]
        R_UI[React Dashboard<br/>3D topology + trace timeline]
        R_Inv[Inventory Store<br/>React state + demo seeds]
        R_Actions[site-actions.js<br/>7 local actions]
        R_Net[Kirana Agent Network<br/>kirana_retailer_assistant]
        R_Runtime[Official Browser Runtime<br/>runtime/ verbatim 39 files]
        R_SiteJS[site.js + assistant.css<br/>DSL + dialog overrides]
    end

    subgraph Alpha["Supplier Origin — localhost:4174 (wholesaler_alpha)"]
        A_UI[Alpha Dashboard<br/>Local Action Workbench]
        A_Cat[Authoritative Catalogue<br/>12 SKUs, discount tiers, margin floors]
        A_Actions[site-actions.js<br/>6 local actions]
        A_Bridge[bridge/bridge-actions.js<br/>4 read-only preview actions]
        A_Net[Alpha Agent Network<br/>wholesaler_alpha_assistant]
        A_Core[bridge-core.js<br/>DOM-free bundle]
    end

    subgraph Beta["Supplier Origin — [::1]:4175 (wholesaler_beta)"]
        B_UI[Beta Dashboard]
        B_Cat[Catalogue 12 SKUs<br/>Faster ETA, tighter margins]
        B_Actions[B site-actions.js]
        B_Bridge[B bridge-actions.js]
        B_Net[Beta Agent Network]
        B_Core[B bridge-core.js]
    end

    R_Runtime --> R_Net
    R_SiteJS --> R_Runtime
    R_Net --> R_Actions
    R_Actions --> R_Inv
    R_Net -. "consent gate + peer call" .-> A_Net
    R_Net -. "consent gate + peer call" .-> B_Net
    A_Net --> A_Actions
    A_Actions --> A_Cat
    B_Net --> B_Actions
    B_Actions --> B_Cat
    A_Net -. "hidden iframe" .-> A_Bridge
    A_Bridge --> A_Core
    B_Net -. "hidden iframe" .-> B_Bridge
    B_Bridge --> B_Core
    A_UI --> A_Cat
    B_UI --> B_Cat
```

### Core Flow — Consent-Gated Quote → Approval → Receipt

```mermaid
flowchart LR
    A[Retailer agent discovers supplier networks] --> B[Consent prompt shows supplier origin and RFQ preview]
    B -->|Declined| X[No peer request is sent]
    B -->|Allowed| C[Supplier read-only bridge returns quote preview]
    C --> D[Retailer validates quote totals in integer paise]
    D --> E[Deterministic ranking: balanced or urgent]
    E --> F[Shopkeeper reviews and confirms the purchase order]
    F --> G[Supplier-origin reservation confirmation]
    G --> H[SHA-256 receipt with idempotent replay protection]
```

## Engineering Deep Dive & Trade-offs

### Decision 1 — Three Distinct Hostnames, Not Three Ports
Why: the runtime stores the visitor's BYOK API key in a cookie. Cookies are hostname-scoped (ignoring port), so localhost:4174 and localhost:4175 share the same cookie jar — meaning a peer network loaded on one tab could read the visitor's key stored by another tab on the same hostname.

Trade-off: every node must be entered on its own tab; there is no single sign-in. In exchange, a partner site never reads another site's key by construction.

Implementation: 127.0.0.1:4173 (retailer), localhost:4174 (alpha), [::1]:4175 (beta). Enforced in verify-phase6.mjs (fails if two nodes share a hostname) and in generate-hosting-configs.mjs.

### Decision 2 — Read-Action Bridge vs. Irreversible Popup
Why: cross-origin reads (get_catalogue, check_availability, generate_bulk_quote, evaluate_counter_offer) are pure and safe — they execute inside a hidden cross-origin iframe (bridge/action-bridge.html) with the supplier's callerOrigins allowlist. But reserve_order commits stock. If it ran in the same iframe, the buyer would never see the supplier's own live IndexedDB state at the moment of commitment.

Trade-off: one extra popup step for reservations. In exchange, the shopkeeper sees the actual stock count, total in INR, and expiry on the supplier's own origin before the write commits. Cross-origin action writes can't lie about the supplier's state because the supplier's own page renders it.

Implementation: site-actions.js marks reserve_order and approve_purchase_order as effect: "irreversible". Only those trigger the browser confirmation dialog. Read/write drafts (quotes, counter-offers) run without extra confirmation because they are reversible.

### Decision 3 — Integer Paise Arithmetic
Why: 0.1 + 0.2 === 0.30000000000000004 in IEEE-754. Every line of pricing math in packages/commerce-domain/src/money.ts operates on integers (₹135.50 → 13550 paise). Conversion to display rupees happens only at the boundary (formatINR).

Trade-off: more verbose code (every operation is toPaise / fromPaise / applyDiscountBpsPaise). In exchange, subtotalPaise - discountPaise + deliveryFeePaise === totalPaise is a hard invariant — verified by validateSupplierQuote on every peer response.

Special case: ceilUnitPricePaiseForMargin(unitCostPaise, minMarginRate) computes ceil(costPaise × 10000 / ((1 - minMarginRate) × 10000)) — exact to 1 paisa, so 6% floor on ₹312.84 gives ₹347.60 not ₹347.61.

### Decision 4 — Verbatim Runtime Copy
Why: the official browser runtime is part of protocol conformance. Modifying it breaks the check against cognizant-ai-labs/agentic-web. scripts/verify-phase6.mjs compares every file in dist/<node>/runtime/ against the upstream reference by SHA-256 — 39 files must match byte-for-byte.

Trade-off: we don't fix upstream bugs ourselves. In exchange, every submission is guaranteed to run the exact reference runtime at commit 588a6b150af31d513a3a8df1be2349d51eabeb58.

Site-specific overrides live in site.js (our file, not upstream): GREETING, DIALOGS.approve_purchase_order, DIALOGS.reserve_order, pre-dialog checkReservation guard, and the password-field harden observer that stops Chrome's password manager from cross-wiping keys.

### Decision 5 — Complete Quote Dominance in Ranking
Why: a lower-total partial quote (e.g. Beta can fulfil 10 of 30 cement bags) would win on cost alone. The shopkeeper would then approve a PO they can't fully fill. rankQuotes in packages/procurement-engine sorts by isEligibleComplete before score — so partial and unavailable quotes always rank below complete quotes regardless of price.

Trade-off: the "best" quote by raw price sometimes isn't recommended. In exchange, a PO is only ever created from a complete quote unless the shopkeeper explicitly ticked "allow partial fulfilment" — the UI surfaces this as a per-line status and the PO creation rejects partial without the flag.

## Tech Stack

| Layer | Choice | Rationale |
| --- | --- | --- |
| Frontend | React 18.3 + TypeScript 5.7 + Vite 6.4 | Strict TS ensures paise-arithmetic interfaces don't drift; Vite builds are <400 ms and produce hashed assets for immutable caching |
| Styling | Pure CSS with custom properties | Zero PostCSS/Tailwind config drift; design tokens in one file (apps/retail-shop/src/styles.css) render the 3D isometric card without JS |
| Domain logic | @dukaan/commerce-domain (pure TS) | Framework-independent, unit-testable, zero runtime deps — same package imported by both the retailer and the wholesaler |
| Agent framework | Official runtime/ (verbatim, SHA-256 verified) | Protocol conformance is non-negotiable; the runtime loads .network.json and calls site-actions.js |
| Network definitions | Neuro SAN HOCON → .network.json | Official format; HOCON is human-readable and the build script validates against JSON Schema |
| Inference | Mozilla Otari (api.otari.ai/api/v1, alibaba/qwen3.8-flash) — visitor BYOK | One OpenAI-compatible endpoint; the runtime lets visitors bring their own key (Groq, OpenRouter, local Ollama, etc.) |
| Storage | React state (retailer) + IndexedDB (wholesaler dashboards) + BroadcastChannel same-origin sync | Local demo state only; honest limitation — not a multi-user database |
| Verification | Node built-in node:test + zero-dep oaw-audit CLI + official build_network.mjs --check + official check_site.mjs | 15 tests + 84 conformance + 28 health + 39 oaw-audit checks — all runnable with npm test / verify:phase6 / audit:oaw / health:all |
| Deployment | Vercel / Netlify / Cloudflare Pages static hosting (three separate projects) | Strict script-src 'self' CSP and per-route headers via _headers (Cloudflare/Netlify) + vercel.json (Vercel) |

## Key Features

### Retailer (Kirana Hub)

- 3D isometric topology hero — pure CSS perspective + rotateX/Y card, no JS animation loop
- **Live KPI strip** — low-stock triggers, verified quotes, current winner (by mode), local PO receipts
- **Protocol Trace timeline** — 5 step cards showing live consent → checksum → ranking → approval progression
- One-click demo prompt chips — 4 chips matching manifest.sample_queries; clicking prefills the chat box and copies to clipboard
- Deterministic inventory table — 10 SKUs; reorder formula visible per row; SKU IDs aligned to both supplier catalogues
- Quote comparison — balanced (lowest complete INR) vs urgent (fastest complete ETA) toggle; COMPLETE / PARTIAL badges; savings vs list
- PO approval — browser dialog shows Supplier, Quote, Total, Delivery, ETA, Supplier page link, Idempotency key; receipt carries SHA-256 digest
- Chat widget — runtime-embedded; BYOK key entry with persistent cookie; pre-dialog checkPurchaseOrderApproval guard refuses stale-version / unapproved calls before opening the dialog

### Wholesalers (Alpha & Beta — same codebase, different profiles)

Two distinct commercial profiles in `packages/test-fixtures`:
- Alpha — 12 SKUs, larger stock (200 oil, 120 rice, 300 cement), deeper bulk tiers (8 / 15 / 20%), 36–48h standard freight, 91% reliability
- Beta — 12 SKUs, tighter stock (45 oil, 30 rice, 10 cement), tighter tiers (5 / 9 / 12%), 6–10h express van, 97% reliability
- **Local Action Workbench** — 3 tabs (Generate Quote, Counter-Offer, Approve & Reserve) exercising real domain logic on the wholesaler's own origin
- Margin-floor negotiation — evaluateCounterOffer returns accepted | countered | rejected; bounded 1 round, 1–5 pp; counter-offer below margin returns the feasible headroom (min 0.5%)
- **Reserved Orders** — confirmed receipts newest-first with canonical SHA-256 digest and Verify Digest button
- **Incoming Business Activity** — chronological log of real actions (never synthetic); each row expandable to inspect the structured JSON payload

### Both — Safety & Honest Boundaries

- Consent gate — visitor sees Contact Wholesaler Alpha? localhost:4174 · est. ~170 tokens · "<first 140 chars>" before any peer network loads
- Zero third-party JS — no CDN scripts, no analytics, no fonts — verified by health:all
- Explicit refusal — unsupported flows (UPI, card, GST e-invoice, credit, live tracking, cancellation) return a plain-text refusal; never asks for OTP/PIN/card
- Idempotent replay — sending the same idempotencyKey returns the original receipt without deducting stock again

## Repository Structure

```text
dukaan-to-dukaan/
├── package.json                          # npm workspaces root + all scripts
├── tsconfig.base.json / tsconfig.json    # strict TS project references
├── .gitattributes / .gitignore           # LF endings for .mjs, ignore logs/deploy/external
├── README.md                             # this file
├── PROJECT_STATUS.md                     # honest phase tracker
├── docs/
│   ├── PROTOCOL_COMPLIANCE.md            # live spec compliance matrix + Phase 4a/4b/5/6 evidence
│   └── SUBMISSION_KIT.md                 # pitch, directory PR draft, Otari feedback, 1:48 video script
├── packages/
│   ├── commerce-domain/                  # @dukaan/commerce-domain — pure TS
│   │   ├── src/{types,money,inventory,pricing,negotiation,reservation,index}.ts
│   │   └── tests/commerce-domain.test.ts # 8 unit tests
│   ├── validation/                       # @dukaan/validation — runtime re-check of peer JSON
│   ├── procurement-engine/               # @dukaan/procurement-engine — deterministic ranking
│   └── test-fixtures/                    # @dukaan/test-fixtures — 10 retail + 12 Alpha + 12 Beta SKUs
├── apps/
│   ├── wholesaler/
│   │   ├── src/
│   │   │   ├── agent/{bridge-core-entry.ts,retailer-input.ts,wholesaler-page-adapter.ts}
│   │   │   ├── profiles/  catalogue/  pricing/  quotes/  reservations/  storage/
│   │   │   ├── components/  App.tsx  main.tsx  styles.css
│   │   ├── agentic/
│   │   │   ├── alpha/{agent-manifest.json,links.json,wholesaler_alpha.hocon}
│   │   │   ├── beta/{agent-manifest.json,links.json,wholesaler_beta.hocon}
│   │   │   └── shared/{site-actions.js,site.js,assistant.css,assistant-section.html,bridge/bridge-actions.js}
│   │   └── tests/wholesaler.test.ts      # 4 unit tests
│   └── retail-shop/
│       ├── src/
│       │   ├── retailerService.ts        # deterministic store logic + quote validation + ranking
│       │   ├── agent/retailer-page-adapter.ts
│       │   ├── App.tsx                   # 3D hero + trace timeline + prompt chips
│       │   └── styles.css
│       ├── agentic/
│       │   ├── agent-manifest.json
│       │   ├── links.json
│       │   ├── kirana_retailer.hocon
│       │   ├── site-actions.js           # 7 local actions
│       │   ├── site.js                   # tailored DIALOGS + checkReservation guard
│       │   └── assistant-section.html / assistant.css
│       └── tests/retailer.test.ts        # 3 unit tests
├── tools/oaw-audit/                      # MIT-licensed zero-dep CLI
│   ├── bin/oaw-audit.mjs                 # checks discovery files, schemas, bridges, CSP
│   └── package.json / LICENSE / README.md
├── scripts/
│   ├── verify-phase6.mjs                 # 84 static conformance + optional --live
│   ├── health-check-all.mjs              # 28 frontend wiring + SKU + shape + live HTTP checks
│   ├── pre-submit-audit.mjs              # secret scan + header + doc audit
│   ├── generate-hosting-configs.mjs      # strict-CSP _headers + vercel.json per site
│   ├── configure-https-origins.mjs       # dry-run-safe origin rewriter for HTTPS deploy
│   ├── patch-bridge-core.mjs             # one-shot script that added retailerInput to bridge-core
│   └── stage-{wholesaler,retailer}-agent.mjs  # copy runtime verbatim + build_network + inject assistant UI
├── .github/workflows/verify-dukaan.yml   # CI: clone pinned upstream + typecheck + tests + verify
├── showcase/.gitkeep                     # drop recorded GIFs here for README
└── external/agentic-web-reference/       # upstream clone pinned at 588a6b1 (gitignored)
```

## Local Setup & Quick Start

### Prerequisites
- Node.js ≥ 22 (verified on v24.14.1)
- npm ≥ 10 (bundled with Node 22+)
- Git for Windows
- Google Chrome (required by the official conformance checker)
- An LLM API key — Otari (otk_...), Groq (gsk_...), OpenRouter (sk-or-...), or a local Ollama server (`http://localhost:11434/v1`)

### Install

```powershell
git clone https://github.com/tahaudaipurwala/Dukaan-to-Dukaan.git
cd Dukaan-to-Dukaan
npm install
```

### Clone pinned upstream reference (required for stage scripts)

```powershell
git clone https://github.com/cognizant-ai-labs/agentic-web.git external/agentic-web-reference
cd external/agentic-web-reference
git checkout 588a6b150af31d513a3a8df1be2349d51eabeb58
cd ../..
```

### Build & verify

```powershell
# Typecheck everything
npm run typecheck
npm --workspace @dukaan/retail-shop run typecheck
npm --workspace @dukaan/wholesaler run typecheck

# Tests — 15 total
npm test
npm --workspace @dukaan/retail-shop run test

# Build all three agentified sites
npm run agent:build              # alpha + beta
npm run agent:build:retail-shop  # retailer

# Static conformance (84 checks, no servers needed)
npm run verify:phase6

# oaw-audit (13 checks per bundle)
npm run audit:oaw

# Full health check (28 checks)
npm run health:all
```

### Run all three sites locally

Open three separate PowerShell windows — each one must stay running (do not press `Ctrl+C`):

```powershell
# Terminal 1 — Retailer on 127.0.0.1:4173
cd C:\dev\dukaan-to-dukaan
New-Item -ItemType Directory -Force -Path "logs" | Out-Null
node external/agentic-web-reference/skills/agentify-website/scripts/serve_site.mjs apps/retail-shop/dist --port 4173 --open-as 127.0.0.1 --log logs/retailer-requests.jsonl

# Terminal 2 — Alpha on localhost:4174
cd C:\dev\dukaan-to-dukaan
node external/agentic-web-reference/skills/agentify-website/scripts/serve_site.mjs apps/wholesaler/dist/alpha --port 4174 --open-as localhost --log logs/alpha-requests.jsonl

# Terminal 3 — Beta on [::1]:4175
cd C:\dev\dukaan-to-dukaan
node external/agentic-web-reference/skills/agentify-website/scripts/serve_site.mjs apps/wholesaler/dist/beta --host ::1 --port 4175 --log logs/beta-requests.jsonl
```

Open Chrome to each URL. In each tab, open **⚙ AI model settings**, choose a provider, paste your key, and select **Save and start**.

### Interactive conformance check

Run the interactive conformance check in a fourth PowerShell window:

```powershell
cd C:\dev\dukaan-to-dukaan
node external/agentic-web-reference/conformance/check_site.mjs http://127.0.0.1:4173/kirana_retailer --local-site
node external/agentic-web-reference/conformance/check_site.mjs http://localhost:4174/wholesaler_alpha --local-site
node external/agentic-web-reference/conformance/check_site.mjs "http://[::1]:4175/wholesaler_beta" --local-site
```

Expected per site: Result: PASS — S1, M1-M5, L1, N1-N12, F1, R1 (file rules) + P1, P3, P5, P6 (page rules). P2 page.model shows INFO (real Otari request skipped without CONFORMANCE_OTARI_API_KEY); S2 site.https shows WARN on localhost (expected — it becomes PASS after HTTPS deploy).

### Environment Variables
The project ships no required environment variables. Everything is configured via the runtime's AI model settings UI (BYOK). The only optional env var:

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `CONFORMANCE_OTARI_API_KEY` | No | (unset) | Real-model request during `check_site.mjs` (P2). Without it, the check uses a stand-in key and marks P2 as INFO. |

Optional — switch to a local LLM (no key, no rate limit, offline):

| Local runner | Base URL to paste in ⚙ AI model settings → Custom | Model | Key |
| :--- | :--- | :--- | :--- |
| Ollama (`ollama serve`) | `http://localhost:11434/v1` | `llama3.2` (or any pulled model) | `ollama` |
| LM Studio (Local Server → Start) | `http://localhost:1234/v1` | Model name shown in LM Studio | `lmstudio` |

### Production HTTPS Deploy

Once you have three HTTPS URLs (Vercel / Netlify / Cloudflare Pages):

```powershell
# 1. Rewrite origins across manifest, HOCON, bridge allowlist, retailer service
node scripts/configure-https-origins.mjs --dry-run `
  --retailer https://<retailer-url> `
  --alpha https://<alpha-url> `
  --beta https://<beta-url>

node scripts/configure-https-origins.mjs --write `
  --retailer https://<retailer-url> `
  --alpha https://<alpha-url> `
  --beta https://<beta-url>

# 2. Rebuild all three sites
npm run agent:build
npm run agent:build:retail-shop

# 3. Generate strict-CSP _headers + vercel.json per site
node scripts/generate-hosting-configs.mjs `
  --retailer https://<retailer-url> `
  --alpha https://<alpha-url> `
  --beta https://<beta-url>

# 4. Verify and deploy
npm run verify:phase6
npm run audit:oaw
npm run release:audit:strict
```

Deploy `apps/retail-shop/dist`, `apps/wholesaler/dist/alpha`, and `apps/wholesaler/dist/beta` as three separate static projects on distinct hostnames.

## Protocol & Action Surface


### Retailer — 7 Local Actions

| Action | Effect | Purpose | Key schema fields |
| :--- | :--- | :--- | :--- |
| get_store_state | read | Returns inventory, thresholds, supplier links, stateVersion | (empty) |
| update_inventory_stock | write | Mutate SKU counts, increments stateVersion | items[]: { productId (enum), stock } |
| compute_restock_plan | read | Reorder formula + RFQ draft under 140 chars | productIds? |
| record_supplier_quote | write | Re-checks paise arithmetic; downgrades partial quotes; rejects tampered totals | supplierId, quoteId, deliveryMode, etaHours, expiresAtIso, isComplete, subtotalPaise, discountPaise, deliveryFeePaise, totalPaise, lines[] |
| compare_supplier_quotes | read | Deterministic rank with balanced / urgent mode | mode, quoteIds? |
| approve_purchase_order | irreversible | Records local PO with SHA-256 quote digest | quoteId, expectedVersion, idempotencyKey, approvalConfirmed |
| get_purchase_order_status | read | Lookup by idempotency key or PO id | idempotencyKey?, orderApprovalId? |

### Wholesaler — 6 Local Actions (Alpha & Beta)

| Action | Effect | Bridge exposure | Notes |
| :--- | :--- | :--- | :--- |
| get_catalogue | read | ✅ yes (read) | Pure snapshot on bridge; live React state locally |
| check_availability | read | ✅ yes (read) | Returns available / partial / out_of_stock / not_carried |
| generate_bulk_quote | write | ✅ yes (read preview) | Local write saves quote; bridge returns pure stateless calculation + retailerInput |
| evaluate_counter_offer | write | ✅ yes (read preview) | 1-round margin-floor check; no stock lock |
| reserve_order | irreversible | ❌ no | Requires expectedVersion, idempotencyKey, approvalConfirmed; opens supplier confirmation dialog |
| get_order_status | read | ❌ no | Buyer receipts never cross the bridge |

### `retailerInput` Shape (wholesaler bridge → retailer record)
Every supplier quote is returned with a retailerInput sub-object in the exact shape website_record_supplier_quote expects — so the retailer agent doesn't need to convert rupee → paise or rename fields:

```json
{
  "supplierId": "alpha",
  "supplierName": "Metro Wholesale Distributors",
  "quoteId": "Q-ALPHA-XXXX",
  "deliveryMode": "delivery",
  "etaHours": 36,
  "expiresAtIso": "2026-12-23T12:00:00.000Z",
  "isComplete": true,
  "subtotalPaise": 1110000,
  "discountPaise": 166500,
  "deliveryFeePaise": 0,
  "totalPaise": 943500,
  "lines": [
    {
      "productId": "SKU-OIL-1L",
      "requestedQty": 30,
      "quotedQty": 30,
      "unitPricePaise": 12150,
      "lineTotalPaise": 364500,
      "status": "available"
    }
  ]
}
```

### Error Responses (consistent across all local actions)
All actions return `{ ok: true, ... }` or `{ ok: false, field: "<field>", reason: "<human explanation>" }`. The model sees the reason and can recover; state is never mutated on refusal.

## Verification & Testing


### What Runs When You Invoke `npm test`

```text
✔ paise and margin floor helpers avoid floating-point drift
✔ discount tiers pick highest eligible tier regardless of array order
✔ reorder quantity follows max(preferred, 2*threshold - stock)
✔ partial stock and missing SKUs are flagged without inflating availability
✔ counter-offer supports accept, partial counter, reject, and 1-round limit
✔ reservation enforces approval, expiry, live stock, idempotency, and SHA-256 digest
✔ end-to-end deterministic procurement: Alpha wins balanced, Beta wins urgent
✔ incomplete lower-cost quote never beats a complete quote, and tampered quotes fail validation
ℹ tests 8 · pass 8 · fail 0

✔ profile resolution locks distinct Alpha/Beta identities and rejects invalid input
✔ catalogue summary, filtering, and tier preview read directly from domain state
✔ Alpha and Beta return genuinely different quotes and Beta flags cement shortfall
✔ counter-offer, approval gate, idempotent reservation, and live stock re-quoting
ℹ tests 4 · pass 4 · fail 0

✔ restock plan uses SKU-aligned stock and computes max(preferred, 2*threshold - stock)
✔ recordSupplierQuote rejects tampered totals and blocks incomplete quotes from beating complete
✔ approvePurchaseOrder enforces approval, version, expiry, idempotency, and SHA-256 digest
ℹ tests 3 · pass 3 · fail 0
```

### What the Four Verification Suites Check

| Suite | Count | Scope |
| :--- | :--- | :--- |
| npm test | 15 | Pure domain logic + inventory + pricing + reservation + SHA-256 + cross-domain integration |
| npm run verify:phase6 | 84 | Per node: required artifacts, runtime SHA-256 parity (39 files), build_network --check, JSON Schema allowlist, irreversible effect confirmations, bridge allowlist & callerOrigins, bridge-core.js smoke tests |
| npm run audit:oaw | 13 per bundle | MIT-licensed CLI: discovery files, protocol identifiers, /api/v1 suffix, distinct peer hostnames, schema depth, bridge action callerOrigins, _headers / vercel.json framing safety + strict CSP |
| npm run health:all | 28 | Frontend wiring (site.js, #agent-app, adapter registration, zero external scripts), SKU alignment across all three nodes, retailerInput shape, optional live HTTP probes (with --live) |

### Edge Cases Verified

- Tampered quote — changing totalPaise by 1 paise → validateSupplierQuote returns { ok: false, errors: [{ path: "finalTotal" }] }
- Partial quote that looks cheap — Beta cement 10/30 bags at lower total than Alpha 30/30 → rankQuotes still ranks Alpha #1
- Expired quote — Date.parse(now) > Date.parse(expiresAt) → approve_purchase_order refuses with quote_expired before dialog opens
- Stale version — expectedVersion !== state.stateVersion → refuses with stale_version; the agent must get_store_state again
- Idempotent replay — same idempotencyKey on second call returns original orderApprovalId with replayed: true, no double decrement
- Counter-offer breach — requesting 5% when margin headroom is 3.40% → supplier returns countered with appliedExtraDiscountPercent: 3.4
- Counter-offer out-of-bounds — requesting 6% or below 1% → rejected with clear reason
- Counter-offer second round — requesting a second counter-offer on the same quote → rejected with Maximum of one counter-offer round per quotation already used.
- Unknown SKU — check_availability returns not_carried for unknown SKU; buildSupplierQuote marks the line not_carried
- Missing items[] — previewCounterOffer({ requestedDiscountPp: 2 }) → { ok: false, field: "items", reason: "..." } (graceful, not throw)
- BYOK key isolation — verified structurally by health-check-all.mjs: no external <script>/<link> in dist/index.html, three distinct hostnames; browser-level verification happens during check_site.mjs --local-site P6 page.key
- Cross-origin framing — supplier bridge must NOT set X-Frame-Options: DENY/SAMEORIGIN; audit:oaw and verify:phase6 both check this — it fails if the header is present

### Browser Testing Checklist (recommended before submission)

- [ ] Chrome normal window — full flow (prompt chip → consent card → quotes → approval dialog → PO receipt)
- [ ] Chrome incognito — fresh key, no cached cookie — full flow again
- [ ] Refresh during negotiation — no crash, quotes table empty (state is in-memory), re-run flow
- [ ] Refresh after PO approval — no duplicate receipt (state resets, matches demo transparency)
- [ ] Supplier tab on localhost:4174 — verify logs/alpha-requests.jsonl is empty until you click Allow on the consent card
- [ ] Decline one supplier on consent card — logs stay empty for that supplier; chat states decline plainly
## Roadmap


The demo is conformance-complete. Post-hackathon / v2 items in priority order:

- Persistent retailer inventory — move apps/retail-shop/src/retailerService.ts state into IndexedDB with the same Web Locks + BroadcastChannel pattern wholesalers use, so a page refresh doesn't reset POs
- Cross-origin reserve_order via bridge/write-window.js — Phase 9: open a supplier-origin popup from the retailer bridge that commits stock under the supplier's own auth, closing the "complete on supplier page" manual step
- Real supplier backend — optional Node/Express static-store adapter per wholesaler, wired through the same site-actions.js interface — no change to the protocol layer
- Wholesaler UI upgrade — bring both suppliers up to the B2B SaaS design language from the retailer (same 3D topology hero + protocol trace timeline); the current amber theme is functional but minimal
- Pre-built deployment recipes — Vercel/Netlify config templates that run configure-https-origins --write as a build step
- oaw-audit as a GitHub Action — publish the MIT CLI to npm and offer a reusable workflow any Open Agentic Web builder can drop into their repo

## Contributing


Issues and PRs welcome. For protocol-related changes, run npm run verify:phase6 && npm run audit:oaw && npm run health:all && npm test before opening a PR — the CI workflow at .github/workflows/verify-dukaan.yml runs the same chain on every push.

The runtime/ folder inside each dist/ is copied verbatim from external/agentic-web-reference/skills/agentify-website/runtime/ at commit 588a6b150af31d513a3a8df1be2349d51eabeb58. Do not modify those files — the conformance suite verifies SHA-256 parity on all 39. Site-specific code lives in site.js and site-actions.js, which are our files.

## Acknowledgments


- **Cognizant AI Labs** — cognizant-ai-labs/agentic-web starter repository, browser runtime, conformance checker, and agentify-website skill — the entire protocol foundation

- **Mozilla Otari** — OpenAI-compatible browser-safe inference router (https://api.otari.ai/api/v1)

- **Neuro SAN** — agent-network HOCON format

---

## License

This project is released under the MIT License.