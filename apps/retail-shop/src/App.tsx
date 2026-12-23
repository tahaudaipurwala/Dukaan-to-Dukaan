import { useCallback, useEffect, useRef, useState } from 'react';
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
} from './retailerService';
import { registerRetailerPageAdapter } from './agent/retailer-page-adapter';
import { Icon } from './components/Icons';
import { NetworkMeshSvg } from './components/NetworkMeshSvg';
import { ScrollReveal } from './components/ScrollReveal';
import { SmoothHorizontalTrack } from './components/SmoothHorizontalTrack';
import { Tilt3DCard } from './components/Tilt3DCard';
import { JudgeModePanel } from './components/JudgeModePanel';

type TraceTone = 'ok' | 'warn' | 'danger' | 'brand';

interface TraceEvent {
  readonly id: number;
  readonly time: string;
  readonly label: string;
  readonly detail: string;
  readonly tone: TraceTone;
}

const DEMO_PROMPTS: ReadonlyArray<{ readonly title: string; readonly query: string }> = [
  {
    title: '1. Audit low stock',
    query: 'Which SKUs are low on stock and how much should I reorder?',
  },
  {
    title: '2. Request supplier quotes',
    query: 'Ask Wholesaler Alpha and Wholesaler Beta to quote my current restock plan.',
  },
  {
    title: '3. Compare balanced vs urgent',
    query: 'Compare the recorded quotes for a balanced order versus an urgent order.',
  },
  {
    title: '4. Verify scope refusal',
    query: 'Check if I can pay Alpha online via UPI from here or cancel a placed order.',
  },
];

function formatHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return urlStr;
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-IN', { hour12: false });
}

function tryPrefillAssistantInput(text: string): boolean {
  const candidates = Array.from(
    document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>(
      '#agent-app [data-ns-slot="chat"] textarea, #agent-app [data-ns-slot="chat"] input[type="text"], #agent-app textarea, #assistant textarea',
    ),
  );
  const input = candidates.find(
    (el) => !el.closest('[data-ns-slot="settings"]') && el.type !== 'password',
  );
  if (!input) return false;
  const proto =
    input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(input, text);
  else input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  return true;
}

export function App() {
  const [state, setState] = useState<RetailerState>(() => createInitialRetailerState());
  const [rankMode, setRankMode] = useState<RankingMode>('balanced');
  const [banner, setBanner] = useState<{ readonly text: string; readonly isError: boolean } | null>(null);
  const [checksumError, setChecksumError] = useState<string | null>(null);
  const [traceEvents, setTraceEvents] = useState<readonly TraceEvent[]>([]);
  const traceSeqRef = useRef(0);
  const stateRef = useRef<RetailerState>(state);
  stateRef.current = state;

  const pushTrace = useCallback((label: string, detail: string, tone: TraceTone) => {
    traceSeqRef.current += 1;
    const entry: TraceEvent = {
      id: traceSeqRef.current,
      time: nowTimeLabel(),
      label,
      detail,
      tone,
    };
    setTraceEvents((prev) => [entry, ...prev].slice(0, 8));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.supplier = 'RETAILER';
    return registerRetailerPageAdapter({
      skuIds: () => stateRef.current.inventory.map((s) => s.productId),
      getStoreState: () => getStoreStateView(stateRef.current),
      updateInventoryStock: (args) => {
        const res = updateInventoryStock(stateRef.current, args.items);
        if (!res.ok) {
          setBanner({ text: res.reason, isError: true });
          pushTrace('Stock update refused', res.reason, 'danger');
          return res;
        }
        stateRef.current = res.nextState;
        setState(res.nextState);
        const msg = `Updated ${res.updated.length} SKU stock count(s) (v${res.stateVersion}).`;
        setBanner({ text: msg, isError: false });
        pushTrace('Stock updated', msg, 'brand');
        return { ok: true, stateVersion: res.stateVersion, updated: res.updated };
      },
      computeRestockPlan: (args) => {
        const res = buildRestockPlan(stateRef.current, args?.productIds);
        pushTrace('Restock plan built', `${res.lineCount} line(s), RFQ ${res.suggestedPartnerRequest.length}/140 chars`, 'brand');
        return res;
      },
      recordSupplierQuote: (args) => {
        const res = recordSupplierQuote(stateRef.current, args);
        if (!res.ok) {
          setChecksumError(res.reason);
          setBanner({ text: res.reason, isError: true });
          pushTrace('Quote checksum rejected', res.reason, 'danger');
          return res;
        }
        setChecksumError(null);
        stateRef.current = res.nextState;
        setState(res.nextState);
        const tag = res.quote.effectiveComplete ? 'complete' : 'partial';
        const msg = `Recorded ${res.quote.supplierName} ${res.quote.quoteId} (${res.quote.totalFormatted}, ${tag}).`;
        setBanner({ text: msg, isError: false });
        pushTrace('Paise checksum verified', msg, res.quote.effectiveComplete ? 'ok' : 'warn');
        return { ok: true, stateVersion: res.stateVersion, quote: res.quote };
      },
      compareSupplierQuotes: (args) => {
        const res = compareSupplierQuotes(stateRef.current, args.mode, args.quoteIds);
        const detail = res.winner
          ? `${args.mode} winner: ${res.winner.supplierName} (${res.winner.totalFormatted}, ${res.winner.complete ? 'complete' : 'partial'})`
          : 'No eligible quotes to rank';
        pushTrace('Quotes ranked', detail, res.winner?.complete ? 'ok' : 'warn');
        return res;
      },
      checkPurchaseOrderApproval: (args) => {
        const res = checkPurchaseOrderApproval(stateRef.current, args);
        if (!res.ok) {
          pushTrace('PO gate refused', res.reason, 'danger');
          return res;
        }
        if (res.replayed) {
          return {
            ok: true,
            summary: {
              replayed: true,
              orderApprovalId: res.receipt.orderApprovalId,
              supplierName: res.receipt.supplierName,
              total: res.receipt.totalFormatted,
            },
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
            note: 'Records approval locally; final stock reservation completes on the supplier page.',
          },
        };
      },
      approvePurchaseOrder: async (args) => {
        const res = await approvePurchaseOrder(stateRef.current, args);
        if (!res.ok) {
          setBanner({ text: res.reason, isError: true });
          pushTrace('PO approval refused', res.reason, 'danger');
          return res;
        }
        if (!res.replayed) {
          stateRef.current = res.nextState;
          setState(res.nextState);
          const msg = `Approved ${res.receipt.orderApprovalId} for ${res.receipt.supplierName} (${res.receipt.totalFormatted}).`;
          setBanner({ text: msg, isError: false });
          pushTrace(
            'SHA-256 PO receipt issued',
            `${res.receipt.orderApprovalId} \u00B7 digest ${res.receipt.quoteDigestSha256.slice(0, 12)}\u2026`,
            'ok',
          );
        } else {
          pushTrace('Idempotent replay', `Returned ${res.receipt.orderApprovalId} without duplicating`, 'brand');
        }
        return {
          ok: true,
          replayed: res.replayed,
          stateVersion: res.stateVersion,
          receipt: res.receipt,
        };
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
    document.getElementById('assistant')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (prefilled && copied) {
      setBanner({ text: 'Prompt loaded into chat and copied. Review it and click Send.', isError: false });
    } else if (prefilled) {
      setBanner({ text: 'Prompt loaded into chat. Review it and click Send.', isError: false });
    } else if (copied) {
      setBanner({ text: 'Prompt copied. Paste it into the chat input below and click Send.', isError: false });
    } else {
      setBanner({ text: `Paste this prompt into the chat input: ${query}`, isError: false });
    }
  }

  async function handleCopyRfq(text: string) {
    try {
      await navigator.clipboard?.writeText(text);
      setBanner({ text: 'Copied RFQ draft to clipboard.', isError: false });
    } catch {
      setBanner({ text: 'Clipboard unavailable; select and copy the RFQ text directly.', isError: true });
    }
  }

  const handleResetDemo = useCallback(() => {
    const fresh = createInitialRetailerState();
    stateRef.current = fresh;
    setState(fresh);
    setRankMode('balanced');
    setChecksumError(null);
    setTraceEvents([]);
    setBanner({ text: 'Demo store state reset to initial seed inventory.', isError: false });
  }, []);

  const plan = buildRestockPlan(state);
  const ranking = compareSupplierQuotes(state, rankMode);
  const quotes = Object.values(state.quotesById);
  const approvals = Object.values(state.approvalsByOrderId);
  const supplierCount = new Set(quotes.map((q) => q.supplierId)).size;
  const completeQuotesCount = quotes.filter((q) => q.effectiveComplete).length;
  const partialQuotesCount = quotes.length - completeQuotesCount;
  const latestPo = approvals[approvals.length - 1] ?? null;

  const alphaInfo = SUPPLIER_DIRECTORY.find((s) => s.id === 'alpha');
  const betaInfo = SUPPLIER_DIRECTORY.find((s) => s.id === 'beta');

  const steps = [
    {
      index: '01',
      title: 'Low-stock trigger',
      cls: plan.lineCount > 0 ? 'is-done' : 'is-active',
      badge: plan.lineCount > 0 ? `${plan.lineCount} flagged` : 'Healthy',
      badgeCls: plan.lineCount > 0 ? 'd2d-badge-warn' : 'd2d-badge-ok',
      copy: `Draft RFQ ${plan.suggestedPartnerRequest.length}/140 characters.`,
    },
    {
      index: '02',
      title: 'Consent-gated RFQ',
      cls: supplierCount > 0 ? 'is-done' : 'is-active',
      badge: supplierCount > 0 ? `${supplierCount}/2 replied` : 'Awaiting call',
      badgeCls: supplierCount > 0 ? 'd2d-badge-ok' : 'd2d-badge-brand',
      copy: 'Approval card displays partner origin and RFQ preview first.',
    },
    {
      index: '03',
      title: 'Paise checksum',
      cls: checksumError ? 'is-error' : quotes.length > 0 ? 'is-done' : '',
      badge: checksumError ? 'Blocked' : quotes.length > 0 ? `${quotes.length} verified` : 'Pending',
      badgeCls: checksumError ? 'd2d-badge-danger' : quotes.length > 0 ? 'd2d-badge-ok' : 'd2d-badge-neutral',
      copy: checksumError ?? 'subtotal - discount + delivery equals totalPaise.',
    },
    {
      index: '04',
      title: 'Complete vs partial',
      cls: ranking.winner ? 'is-done' : '',
      badge: ranking.winner ? (ranking.winner.complete ? 'Complete win' : 'Partial only') : 'Pending',
      badgeCls: ranking.winner ? (ranking.winner.complete ? 'd2d-badge-ok' : 'd2d-badge-warn') : 'd2d-badge-neutral',
      copy: quotes.length > 0
        ? `${completeQuotesCount} complete, ${partialQuotesCount} partial (${rankMode}).`
        : 'Lower-cost partial offers never outrank complete quotes.',
    },
    {
      index: '05',
      title: 'SHA-256 PO receipt',
      cls: latestPo ? 'is-done' : '',
      badge: latestPo ? latestPo.orderApprovalId : 'Gated',
      badgeCls: latestPo ? 'd2d-badge-ok' : 'd2d-badge-neutral',
      copy: latestPo
        ? `Digest ${latestPo.quoteDigestSha256.slice(0, 12)}\u2026 recorded locally.`
        : 'Browser requests confirmation before irreversible approval.',
    },
  ];

  const quoteTrackSlides =
    ranking.ranked.length > 0
      ? ranking.ranked.map((row) => (
          <div key={row.quoteId} className={`quote-slide-card ${row.rank === 1 && row.complete ? 'is-winner' : ''}`}>
            <div className="kpi-head">
              <span className="d2d-badge d2d-badge-neutral tabular">Rank #{row.rank}</span>
              <span className={`d2d-badge ${row.complete ? 'd2d-badge-ok' : 'd2d-badge-warn'}`}>
                {row.complete ? 'COMPLETE' : 'PARTIAL'}
              </span>
            </div>
            <strong className="mesh-title">{row.supplierName}</strong>
            <div className="quote-price tabular">{row.totalFormatted}</div>
            <div className="kpi-foot tabular">
              {row.etaHours}h ETA &middot; {row.deliveryMode} &middot; <span className="mono">{row.quoteId}</span>
            </div>
            <a className="d2d-btn d2d-btn-secondary" href={row.supplierPageUrl} target="_blank" rel="noreferrer">
              Open supplier <Icon name="externalLink" size={14} />
            </a>
          </div>
        ))
      : SUPPLIER_DIRECTORY.map((sup) => (
          <div key={sup.id} className="quote-slide-card">
            <div className="kpi-head">
              <span className="d2d-icon-badge d2d-icon-badge-sm">
                <Icon name={sup.id === 'alpha' ? 'warehouse' : 'truck'} size={15} />
              </span>
              <span className="d2d-badge d2d-badge-neutral">Connected Peer</span>
            </div>
            <strong className="mesh-title">{sup.name}</strong>
            <div className="d2d-skeleton" style={{ height: 22, width: '68%' }} />
            <div className="d2d-skeleton" style={{ height: 12, width: '90%' }} />
            <a className="d2d-btn d2d-btn-secondary" href={sup.pageUrl} target="_blank" rel="noreferrer">
              Inspect origin <Icon name="externalLink" size={14} />
            </a>
          </div>
        ));

  return (
    <div className="d2d-page" data-supplier="RETAILER">
      <nav className="d2d-topbar" aria-label="Portal navigation">
        <div className="d2d-container d2d-topbar-inner">
          <div className="d2d-brand-lockup">
            <span className="d2d-icon-badge">
              <Icon name="store" size={18} />
            </span>
            <div className="d2d-brand-text">
              <span className="d2d-brand-title">Dukaan-to-Dukaan</span>
              <span className="d2d-brand-sub tabular">Kirana Hub &middot; {formatHost(window.location.origin)}</span>
            </div>
          </div>

          <div className="d2d-nav-links">
            <a className="d2d-nav-pill" href="#judge-mode">Judge Mode</a>
            <a className="d2d-nav-pill" href="#trace">Protocol Trace</a>
            <a className="d2d-nav-pill" href="#operations">Inventory &amp; Quotes</a>
            <a className="d2d-nav-pill" href="#assistant">Assistant</a>
            <a className="d2d-nav-pill" href="/agent-manifest.json" target="_blank" rel="noreferrer">
              Manifest <Icon name="externalLink" size={12} />
            </a>
          </div>
        </div>
      </nav>

      <main className="d2d-container d2d-sections">
        <section aria-label="Store overview">
          <div className="hero-bento">
            <div className="hero-main">
              <div className="hero-top-copy">
                <span className="hero-eyebrow">
                  <Icon name="shield" size={13} />
                  Open Agentic Web &middot; nsdeploy-link/v1
                </span>
                <h1 className="hero-title">{state.storeName}</h1>
                <p className="hero-lead">
                  Monitor store inventory in {state.location}, dispatch short consent-gated RFQs to independent
                  wholesalers on separate origins, verify integer-paise math, and approve purchase orders locally.
                </p>
              </div>
              <div className="hero-actions">
                <a href="#assistant" className="d2d-btn d2d-btn-primary">
                  Open Procurement Assistant <Icon name="arrowRight" size={16} />
                </a>
                {SUPPLIER_DIRECTORY.map((sup) => (
                  <a key={sup.id} href={sup.pageUrl} target="_blank" rel="noreferrer" className="d2d-btn d2d-btn-secondary">
                    <Icon name={sup.id === 'alpha' ? 'warehouse' : 'truck'} size={15} />
                    {sup.name} ({formatHost(sup.pageUrl)})
                  </a>
                ))}
              </div>
            </div>

            <Tilt3DCard className="mesh-3d-card" maxTiltDeg={6}>
              <NetworkMeshSvg
                retailerHost={formatHost(window.location.origin)}
                alphaHost={alphaInfo ? formatHost(alphaInfo.pageUrl) : 'd2d-wholesaler-alpha.netlify.app'}
                betaHost={betaInfo ? formatHost(betaInfo.pageUrl) : 'd2d-wholesaler-beta.netlify.app'}
                stateVersion={state.stateVersion}
                quotesCount={quotes.length}
              />
            </Tilt3DCard>
          </div>

          <div className="kpi-bento">
            <article className="d2d-card d2d-card-interactive kpi-tile kpi-tile-featured">
              <div className="kpi-head">
                <span className="kpi-label">Active Recommendation ({rankMode})</span>
                <span className="d2d-icon-badge d2d-icon-badge-sm">
                  <Icon name="layers" size={15} />
                </span>
              </div>
              <div className="kpi-num tabular">{ranking.winner ? ranking.winner.totalFormatted : 'Awaiting Quotes'}</div>
              <div className="kpi-foot tabular">
                {ranking.winner
                  ? `${ranking.winner.supplierName} \u00B7 ${ranking.winner.etaHours}h ETA \u00B7 ${ranking.winner.complete ? 'complete' : 'partial'}`
                  : 'Request quotes below to rank Alpha and Beta deterministically.'}
              </div>
            </article>

            <article className="d2d-card d2d-card-interactive kpi-tile">
              <div className="kpi-head">
                <span className="kpi-label">Low Stock</span>
                <span className="d2d-icon-badge d2d-icon-badge-sm d2d-icon-badge-warn">
                  <Icon name="alert" size={15} />
                </span>
              </div>
              <div className="kpi-num tabular">{plan.lineCount}</div>
              <div className="kpi-foot tabular">of {state.inventory.length} tracked SKUs</div>
            </article>

            <article className="d2d-card d2d-card-interactive kpi-tile">
              <div className="kpi-head">
                <span className="kpi-label">Verified Quotes</span>
                <span className="d2d-icon-badge d2d-icon-badge-sm">
                  <Icon name="shield" size={15} />
                </span>
              </div>
              <div className="kpi-num tabular">{quotes.length}</div>
              <div className="kpi-foot tabular">{completeQuotesCount} complete &middot; {partialQuotesCount} partial</div>
            </article>

            <article className="d2d-card d2d-card-interactive kpi-tile">
              <div className="kpi-head">
                <span className="kpi-label">PO Receipts</span>
                <span className="d2d-icon-badge d2d-icon-badge-sm d2d-icon-badge-ok">
                  <Icon name="receipt" size={15} />
                </span>
              </div>
              <div className="kpi-num tabular">{approvals.length}</div>
              <div className="kpi-foot tabular">SHA-256 digest &middot; v{state.stateVersion}</div>
            </article>
          </div>

          {banner ? (
            <div role="status" className={`status-banner ${banner.isError ? 'is-error' : ''}`}>
              <Icon name={banner.isError ? 'alert' : 'check'} size={16} />
              <span>{banner.text}</span>
            </div>
          ) : null}

          <JudgeModePanel
            skuCount={state.inventory.length}
            lowStockCount={plan.lineCount}
            supplierReplyCount={supplierCount}
            quoteCount={quotes.length}
            completeQuoteCount={completeQuotesCount}
            partialQuoteCount={partialQuotesCount}
            checksumError={checksumError}
            hasWinner={ranking.winner !== null}
            winnerSummary={ranking.winner ? `${ranking.winner.supplierName} (${ranking.winner.totalFormatted}, ${ranking.winner.etaHours}h ETA)` : null}
            rankMode={rankMode}
            poCount={approvals.length}
            latestPoId={latestPo ? latestPo.orderApprovalId : null}
            stateVersion={state.stateVersion}
            traceCount={traceEvents.length}
            expectedThemeHex="#1D4ED8"
            onLoadPrompt={(q) => { void handlePromptChipClick(q); }}
            onSetRankMode={setRankMode}
            onResetDemo={handleResetDemo}
          />
        </section>

        <ScrollReveal>
          <section id="trace" className="d2d-card">
            <div className="section-head">
              <div className="section-title-group">
                <span className="section-kicker">Protocol Verification</span>
                <h2 className="section-title">Live Negotiation Trace</h2>
                <p className="section-desc">
                  Inspect each step from stock detection through consent approval, integer-paise checks, and local receipt hashing.
                </p>
              </div>
              <span className="d2d-badge d2d-badge-brand">
                <Icon name="lock" size={12} /> Zero third-party scripts
              </span>
            </div>

            <div className="timeline-grid">
              {steps.map((step) => (
                <article key={step.index} className={`step-tile ${step.cls}`}>
                  <div className="step-top">
                    <span className="step-num">STEP {step.index}</span>
                    <span className={`d2d-badge ${step.badgeCls}`}>{step.badge}</span>
                  </div>
                  <div className="step-heading">{step.title}</div>
                  <p className="step-copy">{step.copy}</p>
                </article>
              ))}
            </div>

            <div className="rfq-box">
              <div>
                <div className="mesh-kicker" style={{ marginBottom: 4 }}>Outbound RFQ Draft (Sent Only After Consent)</div>
                <code className="rfq-code">{plan.suggestedPartnerRequest}</code>
              </div>
              <div className="rfq-meta">
                <span className={`d2d-badge tabular ${plan.suggestedPartnerRequest.length <= 140 ? 'd2d-badge-ok' : 'd2d-badge-danger'}`}>
                  {plan.suggestedPartnerRequest.length} / 140 chars
                </span>
                <button
                  type="button"
                  className="d2d-btn d2d-btn-secondary"
                  style={{ minHeight: 34, padding: '0 12px' }}
                  onClick={() => handleCopyRfq(plan.suggestedPartnerRequest)}
                >
                  <Icon name="copy" size={14} /> Copy RFQ
                </button>
              </div>
            </div>

            {traceEvents.length > 0 ? (
              <ul className="trace-list" aria-label="Recent protocol events">
                {traceEvents.map((ev) => (
                  <li key={ev.id} className="trace-item">
                    <span className="mono tabular" style={{ color: 'var(--ink-subtle)' }}>{ev.time}</span>
                    <span className={`d2d-badge d2d-badge-${ev.tone}`}>{ev.label}</span>
                    <span>{ev.detail}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section id="operations">
            <div className="section-head">
              <div className="section-title-group">
                <span className="section-kicker">Store Operations</span>
                <h2 className="section-title">Inventory Triggers &amp; Supplier Quotes</h2>
                <p className="section-desc">
                  Reorder formula runs deterministically as max(preferred, 2 &times; threshold &minus; stock). Partial quotes never beat complete offers.
                </p>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: '0.84rem', fontWeight: 600 }}>
                <Icon name="sliders" size={15} />
                <select
                  className="d2d-select"
                  aria-label="Ranking mode"
                  value={rankMode}
                  onChange={(e) => setRankMode(e.target.value as RankingMode)}
                >
                  <option value="balanced">Balanced (lowest complete INR)</option>
                  <option value="urgent">Urgent (fastest complete ETA)</option>
                </select>
              </label>
            </div>

            <div className="ops-bento">
              <article className="d2d-card">
                <div className="kpi-head" style={{ marginBottom: 16 }}>
                  <h3 style={{ fontSize: '1.1rem' }}>Store Inventory ({state.inventory.length} SKUs)</h3>
                  <span className="d2d-badge d2d-badge-neutral tabular">{plan.lineCount} low stock</span>
                </div>
                <div className="table-scroll">
                  <table className="d2d-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th className="num-col">On Hand</th>
                        <th className="num-col">Threshold</th>
                        <th>Status / Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.inventory.map((sku) => {
                        const line = plan.lines.find((l) => l.productId === sku.productId);
                        return (
                          <tr key={sku.productId}>
                            <td>
                              <span className="sku-name">{sku.name}</span>
                              <span className="sku-id">{sku.productId}</span>
                            </td>
                            <td className="num-col">{sku.stock} {sku.unit}</td>
                            <td className="num-col">{sku.threshold}</td>
                            <td>
                              {line ? (
                                <span className="d2d-badge d2d-badge-warn tabular">
                                  Reorder {line.reorderQty} {sku.unit}
                                </span>
                              ) : (
                                <span className="d2d-badge d2d-badge-ok">Healthy</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="d2d-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className="kpi-head">
                  <h3 style={{ fontSize: '1.1rem' }}>Supplier Quote Deck</h3>
                  <span className="d2d-badge d2d-badge-brand tabular">{quotes.length} recorded</span>
                </div>

                <SmoothHorizontalTrack label="Supplier quotes and peers" items={quoteTrackSlides} />

                {ranking.ranked.length === 0 ? (
                  <p className="empty-copy">
                    Drag the deck above or trigger prompt #2 below to pull live quotes from Wholesaler Alpha and Beta.
                  </p>
                ) : (
                  <div className="table-scroll">
                    <table className="d2d-table">
                      <thead>
                        <tr>
                          <th>Rank</th>
                          <th>Supplier</th>
                          <th>Status</th>
                          <th className="num-col">ETA</th>
                          <th className="num-col">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ranking.ranked.map((row) => (
                          <tr key={row.quoteId}>
                            <td className="tabular">#{row.rank}</td>
                            <td>
                              <span className="sku-name">{row.supplierName}</span>
                              <span className="sku-id">{row.quoteId}</span>
                            </td>
                            <td>
                              <span className={`d2d-badge ${row.complete ? 'd2d-badge-ok' : 'd2d-badge-warn'}`}>
                                {row.complete ? 'COMPLETE' : 'PARTIAL'}
                              </span>
                            </td>
                            <td className="num-col">{row.etaHours}h</td>
                            <td className="num-col" style={{ fontWeight: 700 }}>{row.totalFormatted}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
            </div>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="d2d-card">
            <div className="section-head" style={{ marginBottom: 18 }}>
              <div className="section-title-group">
                <span className="section-kicker">Audit Receipts</span>
                <h2 className="section-title">Local PO Approvals ({approvals.length})</h2>
                <p className="section-desc">
                  Each confirmed approval stores a canonical SHA-256 digest (not a cryptographic signature). Complete final stock reservation on the supplier origin.
                </p>
              </div>
            </div>

            {approvals.length === 0 ? (
              <div className="empty-skeleton-box">
                <div className="d2d-skeleton" style={{ height: 18, width: '36%' }} />
                <div className="d2d-skeleton" style={{ height: 14, width: '64%' }} />
                <p className="empty-copy">No approved purchase orders in this browser tab yet.</p>
              </div>
            ) : (
              <div className="po-grid">
                {approvals.map((po) => (
                  <article key={po.orderApprovalId} className="po-card">
                    <div className="po-top">
                      <strong className="mono">{po.orderApprovalId}</strong>
                      <span className="po-amount tabular">{po.totalFormatted}</span>
                    </div>
                    <div className="kpi-foot">
                      {po.supplierName} &middot; {po.deliveryMode} &middot; {po.etaHours}h ETA
                    </div>
                    <code className="po-digest">SHA-256: {po.quoteDigestSha256}</code>
                    <a href={po.supplierPageUrl} target="_blank" rel="noreferrer" className="d2d-btn d2d-btn-secondary">
                      Open supplier to reserve <Icon name="externalLink" size={14} />
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section id="assistant-prompts" className="d2d-card">
            <div className="section-head" style={{ marginBottom: 16 }}>
              <div className="section-title-group">
                <span className="section-kicker">Embedded Browser Runtime</span>
                <h2 className="section-title">Procurement Assistant</h2>
                <p className="section-desc">
                  Select a prompt below to load it into chat. Messages and page data read by tools go only to the LLM provider configured in settings. Partner supplier calls ask for consent first.
                </p>
              </div>
              <span className="d2d-badge d2d-badge-ok">
                <Icon name="shield" size={12} /> 7 local tools
              </span>
            </div>

            <div className="chip-grid" aria-label="One-click demo prompts">
              {DEMO_PROMPTS.map((chip) => (
                <button
                  key={chip.title}
                  type="button"
                  className="prompt-chip-card"
                  onClick={() => handlePromptChipClick(chip.query)}
                >
                  <span className="prompt-chip-title">
                    <Icon name="bolt" size={14} />
                    {chip.title}
                  </span>
                  <span className="prompt-chip-text">{chip.query}</span>
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
              <a href="#assistant" className="d2d-btn d2d-btn-primary">
                Jump to Live Assistant Chat <Icon name="arrowRight" size={15} />
              </a>
              <span className="kpi-foot">Prompt chips load text into the injected assistant chat below and copy it.</span>
            </div>
          </section>
        </ScrollReveal>

        <footer className="d2d-footer">
          <span>Dukaan-to-Dukaan &middot; Fictional demo inventory priced in INR</span>
          <span className="mono tabular">Origin: {window.location.origin} &middot; State v{state.stateVersion}</span>
        </footer>
      </main>
    </div>
  );
}