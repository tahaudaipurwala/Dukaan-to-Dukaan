import { useCallback, useEffect, useRef, useState } from "react";
import "./styles.css";
import {
  SUPPLIER_DIRECTORY,
  approvePurchaseOrder,
  buildRestockPlan,
  checkPurchaseOrderApproval,
  compareSupplierQuotes,
  createInitialRetailerState,
  getStoreStateView,
  lookupPurchaseOrderStatus,
  recordSupplierQuote,
  updateInventoryStock,
  type RankingMode,
  type RetailerState,
} from "./retailerService";
import { registerRetailerPageAdapter } from "./agent/retailer-page-adapter";

type TraceTone = "ok" | "warn" | "danger" | "brand";

interface TraceEvent {
  id: number;
  time: string;
  label: string;
  detail: string;
  tone: TraceTone;
}

const DEMO_PROMPTS: Array<{ shortLabel: string; query: string }> = [
  { shortLabel: "1. Low stock & reorder plan", query: "Which SKUs are low on stock and how much should I reorder?" },
  { shortLabel: "2. Quote Alpha & Beta", query: "Ask Wholesaler Alpha and Wholesaler Beta to quote my current restock plan." },
  { shortLabel: "3. Compare balanced vs urgent", query: "Compare the recorded quotes for a balanced order versus an urgent order." },
  { shortLabel: "4. Test scope refusal (UPI/cancel)", query: "Check if I can pay Alpha online via UPI from here or cancel a placed order." },
];

function formatHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return urlStr;
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString("en-IN", { hour12: false });
}

function tryPrefillAssistantInput(text: string): boolean {
  const input = document.querySelector<HTMLTextAreaElement | HTMLInputElement>(
    '#agent-app [data-ns-slot="chat"] textarea, #agent-app [data-ns-slot="chat"] input[type="text"]'
  );
  if (!input) return false;
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(input, text);
  else input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
  return true;
}

export function App() {
  const [state, setState] = useState<RetailerState>(() => createInitialRetailerState());
  const [rankMode, setRankMode] = useState<RankingMode>("balanced");
  const [banner, setBanner] = useState<{ text: string; isError: boolean } | null>(null);
  const [checksumError, setChecksumError] = useState<string | null>(null);
  const [traceEvents, setTraceEvents] = useState<TraceEvent[]>([]);
  const traceSeqRef = useRef(0);
  const stateRef = useRef<RetailerState>(state);
  stateRef.current = state;

  const pushTrace = useCallback((label: string, detail: string, tone: TraceTone) => {
    traceSeqRef.current += 1;
    const entry: TraceEvent = { id: traceSeqRef.current, time: nowTimeLabel(), label, detail, tone };
    setTraceEvents((prev) => [entry, ...prev].slice(0, 8));
  }, []);

  useEffect(() => {
    return registerRetailerPageAdapter({
      skuIds: () => stateRef.current.inventory.map((s) => s.productId),
      getStoreState: () => getStoreStateView(stateRef.current),
      updateInventoryStock: (args) => {
        const res = updateInventoryStock(stateRef.current, args.items);
        if (!res.ok) {
          setBanner({ text: res.reason, isError: true });
          pushTrace("Stock update refused", res.reason, "danger");
          return res;
        }
        stateRef.current = res.nextState;
        setState(res.nextState);
        const msg = `Updated ${res.updated.length} SKU stock count(s) (v${res.stateVersion}).`;
        setBanner({ text: msg, isError: false });
        pushTrace("Stock updated", msg, "brand");
        return { ok: true, stateVersion: res.stateVersion, updated: res.updated };
      },
      computeRestockPlan: (args) => {
        const res = buildRestockPlan(stateRef.current, args?.productIds);
        pushTrace("Restock plan built", `${res.lineCount} line(s), RFQ ${res.suggestedPartnerRequest.length}/140 chars`, "brand");
        return res;
      },
      recordSupplierQuote: (args) => {
        const res = recordSupplierQuote(stateRef.current, args);
        if (!res.ok) {
          setChecksumError(res.reason);
          setBanner({ text: res.reason, isError: true });
          pushTrace("Quote checksum rejected", res.reason, "danger");
          return res;
        }
        setChecksumError(null);
        stateRef.current = res.nextState;
        setState(res.nextState);
        const tag = res.quote.effectiveComplete ? "complete" : "partial";
        const msg = `Recorded ${res.quote.supplierName} ${res.quote.quoteId} (${res.quote.totalFormatted}, ${tag}).`;
        setBanner({ text: msg, isError: false });
        pushTrace("Paise checksum verified", msg, res.quote.effectiveComplete ? "ok" : "warn");
        return { ok: true, stateVersion: res.stateVersion, quote: res.quote };
      },
      compareSupplierQuotes: (args) => {
        const res = compareSupplierQuotes(stateRef.current, args.mode, args.quoteIds);
        const detail = res.winner
          ? `${args.mode} winner: ${res.winner.supplierName} (${res.winner.totalFormatted}, ${res.winner.complete ? "complete" : "partial"})`
          : "No eligible quotes to rank";
        pushTrace("Quotes ranked", detail, res.winner?.complete ? "ok" : "warn");
        return res;
      },
      checkPurchaseOrderApproval: (args) => {
        const res = checkPurchaseOrderApproval(stateRef.current, args);
        if (!res.ok) {
          pushTrace("PO gate refused", res.reason, "danger");
          return res;
        }
        if (res.replayed) {
          return {
            ok: true,
            summary: { replayed: true, orderApprovalId: res.receipt.orderApprovalId, supplierName: res.receipt.supplierName, total: res.receipt.totalFormatted },
          };
        }
        return {
          ok: true,
          summary: {
            quoteId: res.quote.quoteId,
            supplierName: res.quote.supplierName,
            total: res.quote.totalFormatted,
            deliveryMode: res.quote.deliveryMode,
            etaHours: res.quote.etaHours,
            supplierPageUrl: res.supplierPageUrl,
            note: "Records approval locally; final stock reservation completes on the supplier's page.",
          },
        };
      },
      approvePurchaseOrder: async (args) => {
        const res = await approvePurchaseOrder(stateRef.current, args);
        if (!res.ok) {
          setBanner({ text: res.reason, isError: true });
          pushTrace("PO approval refused", res.reason, "danger");
          return res;
        }
        if (!res.replayed) {
          stateRef.current = res.nextState;
          setState(res.nextState);
          const msg = `Approved ${res.receipt.orderApprovalId} for ${res.receipt.supplierName} (${res.receipt.totalFormatted}).`;
          setBanner({ text: msg, isError: false });
          pushTrace("SHA-256 PO receipt issued", `${res.receipt.orderApprovalId} · digest ${res.receipt.quoteDigestSha256.slice(0, 12)}…`, "ok");
        } else {
          pushTrace("Idempotent replay", `Returned ${res.receipt.orderApprovalId} without duplicating`, "brand");
        }
        return { ok: true, replayed: res.replayed, stateVersion: res.stateVersion, receipt: res.receipt };
      },
      getPurchaseOrderStatus: (args) => lookupPurchaseOrderStatus(stateRef.current, args),
    });
  }, [pushTrace]);

  async function handlePromptChipClick(query: string) {
    const prefilled = tryPrefillAssistantInput(query);
    let copied = false;
    try {
      await navigator.clipboard?.writeText(query);
      copied = true;
    } catch {
      copied = false;
    }
    document.getElementById("assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (prefilled && copied) {
      setBanner({ text: "Prompt loaded into the assistant box and copied — review and press Send.", isError: false });
    } else if (prefilled) {
      setBanner({ text: "Prompt loaded into the assistant box — review and press Send.", isError: false });
    } else if (copied) {
      setBanner({ text: "Prompt copied — paste it into the assistant chat box below and press Send.", isError: false });
    } else {
      setBanner({ text: `Copy this prompt into the assistant box: "${query}"`, isError: false });
    }
  }

  const plan = buildRestockPlan(state);
  const ranking = compareSupplierQuotes(state, rankMode);
  const quotes = Object.values(state.quotesById);
  const approvals = Object.values(state.approvalsByOrderId);
  const supplierCount = new Set(quotes.map((q) => q.supplierId)).size;
  const completeQuotesCount = quotes.filter((q) => q.effectiveComplete).length;
  const partialQuotesCount = quotes.length - completeQuotesCount;
  const latestPo = approvals[approvals.length - 1] ?? null;
  const alphaInfo = SUPPLIER_DIRECTORY.find((s) => s.id === "alpha");
  const betaInfo = SUPPLIER_DIRECTORY.find((s) => s.id === "beta");

  const steps = [
    {
      index: "Step 1",
      title: "Low-stock trigger",
      status: plan.lineCount > 0 ? "done" : "active",
      badge: plan.lineCount > 0 ? `${plan.lineCount} triggered` : "All healthy",
      badgeClass: plan.lineCount > 0 ? "badge-warn" : "badge-ok",
      detail: `RFQ draft ${plan.suggestedPartnerRequest.length}/140 chars`,
    },
    {
      index: "Step 2",
      title: "Consent-gated RFQ",
      status: supplierCount > 0 ? "done" : "active",
      badge: supplierCount > 0 ? `${supplierCount}/2 quoted` : "Awaiting call",
      badgeClass: supplierCount > 0 ? "badge-ok" : "badge-brand",
      detail: "Browser shows partner + 140-char preview before sending",
    },
    {
      index: "Step 3",
      title: "Paise checksum",
      status: checksumError ? "error" : quotes.length > 0 ? "done" : "",
      badge: checksumError ? "Tamper blocked" : quotes.length > 0 ? `${quotes.length} verified` : "Pending",
      badgeClass: checksumError ? "badge-danger" : quotes.length > 0 ? "badge-ok" : "badge-neutral",
      detail: checksumError ?? "subtotal - discount + delivery === totalPaise",
    },
    {
      index: "Step 4",
      title: "Complete vs partial",
      status: ranking.winner ? "done" : "",
      badge: ranking.winner ? (ranking.winner.complete ? "COMPLETE win" : "PARTIAL only") : "Pending",
      badgeClass: ranking.winner ? (ranking.winner.complete ? "badge-ok" : "badge-warn") : "badge-neutral",
      detail: quotes.length > 0 ? `${completeQuotesCount} complete, ${partialQuotesCount} partial (${rankMode})` : "Partial quotes never beat complete quotes",
    },
    {
      index: "Step 5",
      title: "SHA-256 PO receipt",
      status: latestPo ? "done" : "",
      badge: latestPo ? latestPo.orderApprovalId : "Approval gated",
      badgeClass: latestPo ? "badge-ok" : "badge-neutral",
      detail: latestPo ? `Digest ${latestPo.quoteDigestSha256.slice(0, 12)}… · local approval` : "Browser confirms effect: irreversible action",
    },
  ];

  return (
    <main className="app-shell">
      <header className="hero">
        <div className="hero-content">
          <span className="eyebrow">
            <span className="dot-live" />
            Open Agentic Web · nsdeploy-link/v1
          </span>
          <h1>{state.storeName}</h1>
          <p className="hero-sub">
            Zero platform lock-in for independent kirana stores in {state.location}. Each wholesaler keeps live stock and pricing on its own origin; every cross-site call asks consent first.
          </p>
          <div className="hero-meta">
            {SUPPLIER_DIRECTORY.map((s) => (
              <a key={s.id} href={s.pageUrl} target="_blank" rel="noreferrer" className={`hero-link ${s.id}`}>
                Open {s.name} ({formatHost(s.pageUrl)}) ↗
              </a>
            ))}
          </div>
        </div>

        <div className="stage-3d" aria-label="Three-origin agentic topology diagram">
          <div className="iso-plane">
            <div className="iso-node hub">
              <div className="iso-kicker">Buyer Orchestrator · Origin 1</div>
              <div className="iso-title">Kirana Retailer Hub</div>
              <div className="iso-port">{formatHost(window.location.origin)} · State v{state.stateVersion}</div>
            </div>
            <div className="iso-rail">⇄ Consent-gated read/quote bridges ⇄</div>
            <div className="iso-node alpha">
              <div className="iso-kicker">Supplier · Origin 2</div>
              <div className="iso-title">Wholesaler Alpha</div>
              <div className="iso-port">{alphaInfo ? formatHost(alphaInfo.pageUrl) : "isolated"}</div>
            </div>
            <div className="iso-node beta">
              <div className="iso-kicker">Supplier · Origin 3</div>
              <div className="iso-title">Wholesaler Beta</div>
              <div className="iso-port">{betaInfo ? formatHost(betaInfo.pageUrl) : "isolated"}</div>
            </div>
          </div>
        </div>
      </header>

      <section className="kpi-grid" aria-label="Live procurement summary">
        <div className="kpi-card">
          <div className="kpi-label">Low-Stock Triggers</div>
          <div className="kpi-value">{plan.lineCount}</div>
          <div className="kpi-foot">Out of {state.inventory.length} tracked SKUs</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Verified Quotes</div>
          <div className="kpi-value">{quotes.length}</div>
          <div className="kpi-foot">{completeQuotesCount} complete · {partialQuotesCount} partial</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Current Winner ({rankMode})</div>
          <div className="kpi-value">{ranking.winner ? ranking.winner.totalFormatted : "—"}</div>
          <div className="kpi-foot">{ranking.winner ? `${ranking.winner.supplierName} · ${ranking.winner.etaHours}h ETA` : "Awaiting supplier quotes"}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Local PO Receipts</div>
          <div className="kpi-value">{approvals.length}</div>
          <div className="kpi-foot">SHA-256 digest · demo only</div>
        </div>
      </section>

      {banner && (
        <p role="status" className={`status-banner ${banner.isError ? "error" : ""}`}>{banner.text}</p>
      )}

      <section className="card" aria-label="Protocol Trace Timeline">
        <div className="card-head">
          <div>
            <h2>Protocol Trace &amp; Negotiation Timeline</h2>
            <p className="card-desc">Live state progression across consent gating, integer-paise checksum verification, ranking, and PO approval.</p>
          </div>
          <span className="badge badge-brand">No third-party scripts · CSP locked</span>
        </div>

        <div className="timeline">
          {steps.map((step) => (
            <article key={step.index} className={`step-card ${step.status}`}>
              <div className="step-top">
                <span className="step-index">{step.index}</span>
                <span className={`badge ${step.badgeClass}`}>{step.badge}</span>
              </div>
              <div className="step-title">{step.title}</div>
              <div className="step-detail">{step.detail}</div>
            </article>
          ))}
        </div>

        <div className="rfq-preview">
          <span><strong>Outbound RFQ draft:</strong> {plan.suggestedPartnerRequest}</span>
          <span className={`badge ${plan.suggestedPartnerRequest.length <= 140 ? "badge-ok" : "badge-danger"}`}>
            {plan.suggestedPartnerRequest.length} / 140 chars
          </span>
        </div>

        {traceEvents.length > 0 && (
          <ul className="trace-log" aria-label="Recent protocol events">
            {traceEvents.map((ev) => (
              <li key={ev.id} className="trace-row">
                <span className="mono muted">{ev.time}</span>
                <span className={`badge badge-${ev.tone}`}>{ev.label}</span>
                <span>{ev.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Inventory &amp; Reorder Triggers</h2>
              <p className="card-desc">Deterministic rule: max(preferred, 2×threshold − stock).</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>SKU</th><th>Stock</th><th>Threshold</th><th>Status / Reorder</th></tr>
              </thead>
              <tbody>
                {state.inventory.map((sku) => {
                  const line = plan.lines.find((l) => l.productId === sku.productId);
                  return (
                    <tr key={sku.productId}>
                      <td>
                        <strong>{sku.name}</strong>
                        <div className="mono muted">{sku.productId}</div>
                      </td>
                      <td className="num">{sku.stock} {sku.unit}</td>
                      <td className="num">{sku.threshold}</td>
                      <td>
                        {line ? (
                          <span className="badge badge-warn">Reorder {line.reorderQty} {sku.unit}</span>
                        ) : (
                          <span className="badge badge-ok">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Recorded Supplier Quotes ({quotes.length})</h2>
              <p className="card-desc">Incomplete quotes never outrank complete quotes.</p>
            </div>
            <select className="select-control" aria-label="Ranking mode" value={rankMode} onChange={(e) => setRankMode(e.target.value as RankingMode)}>
              <option value="balanced">Balanced (lowest complete INR)</option>
              <option value="urgent">Urgent (fastest complete ETA)</option>
            </select>
          </div>
          {ranking.ranked.length === 0 ? (
            <p className="empty-state">No supplier quotes recorded yet. Click prompt chip #2 below to request live quotes from Wholesaler Alpha and Beta.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Rank</th><th>Supplier</th><th>Completeness</th><th>ETA</th><th>Total</th></tr>
                </thead>
                <tbody>
                  {ranking.ranked.map((row) => (
                    <tr key={row.quoteId}>
                      <td className="num">#{row.rank}</td>
                      <td>
                        <strong>{row.supplierName}</strong>
                        <div className="mono muted">{row.quoteId}</div>
                      </td>
                      <td>
                        <span className={`badge ${row.complete ? "badge-ok" : "badge-warn"}`}>
                          {row.complete ? "COMPLETE" : "PARTIAL"}
                        </span>
                      </td>
                      <td className="num">{row.etaHours}h</td>
                      <td className="num"><strong>{row.totalFormatted}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Local PO Approvals ({approvals.length})</h2>
            <p className="card-desc">Demo purchase-order approvals signed with a canonical SHA-256 quote digest; final stock reservation completes on the winning supplier origin.</p>
          </div>
        </div>
        {approvals.length === 0 ? (
          <p className="empty-state">No approved purchase orders in this tab yet.</p>
        ) : (
          <ul className="po-list">
            {approvals.map((po) => (
              <li key={po.orderApprovalId} className="po-item">
                <div>
                  <strong>{po.orderApprovalId}</strong> — {po.supplierName}{" "}
                  <span className="num">({po.totalFormatted})</span>{" "}
                  <span className="mono muted">SHA-256 {po.quoteDigestSha256.slice(0, 12)}…</span>
                </div>
                <a href={po.supplierPageUrl} target="_blank" rel="noreferrer" className="po-link">
                  Complete reservation on supplier page ↗
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="assistant" className="card">
        <div className="card-head">
          <div>
            <h2>Procurement Assistant</h2>
            <p className="assistant-note">
              Click any demo prompt chip to load or copy it for the assistant. Messages and read page data go only to the LLM key provider you enter; supplier calls ask consent first.
            </p>
          </div>
        </div>

        <div className="chip-row" aria-label="One-click demo prompts">
          {DEMO_PROMPTS.map((chip) => (
            <button key={chip.shortLabel} type="button" className="prompt-chip" onClick={() => handlePromptChipClick(chip.query)} title={chip.query}>
              {chip.shortLabel}
            </button>
          ))}
        </div>

        <p id="assistant-status" role="status" className="muted" />
        <div id="agent-app">
          <div data-ns-slot="header" />
          <div data-ns-slot="settings" />
          <div data-ns-slot="agents" />
          <div data-ns-slot="chat" />
        </div>
      </section>
    </main>
  );
}