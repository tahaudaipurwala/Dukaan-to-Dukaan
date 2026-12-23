import { useEffect, useState } from 'react';
import { formatINR } from '@dukaan/commerce-domain';
import type {
  CounterOfferResult,
  SupplierQuote,
  SupplierSku,
} from '@dukaan/commerce-domain';
import type { ReservationOutcomeValue } from '../reservations/index.js';
import type { WholesalerCommandResult } from '../types/wholesaler.js';
import { Icon } from './Icons.js';

type WorkbenchTab = 'quote' | 'counter' | 'reserve';

interface DraftLine {
  readonly rowId: string;
  readonly productId: string;
  readonly quantityText: string;
}

interface LocalActionWorkbenchProps {
  readonly catalogue: readonly SupplierSku[];
  readonly quotes: readonly SupplierQuote[];
  readonly onGenerateQuote: (payload: unknown) => Promise<WholesalerCommandResult<SupplierQuote>>;
  readonly onCounterOffer: (
    payload: unknown,
    requesterOrigin: string | null,
  ) => Promise<WholesalerCommandResult<CounterOfferResult>>;
  readonly onReserve: (
    payload: unknown,
  ) => Promise<WholesalerCommandResult<ReservationOutcomeValue>>;
}

function makeLowStockPreset(): DraftLine[] {
  return [
    { rowId: 'row-oil', productId: 'SKU-OIL-1L', quantityText: '30' },
    { rowId: 'row-rice', productId: 'SKU-RICE-5KG', quantityText: '20' },
  ];
}

function makeCementShortfallPreset(): DraftLine[] {
  return [{ rowId: 'row-cem', productId: 'SKU-CEM-50KG', quantityText: '30' }];
}

export function LocalActionWorkbench({
  catalogue,
  quotes,
  onGenerateQuote,
  onCounterOffer,
  onReserve,
}: LocalActionWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('quote');
  const [requesterOrigin, setRequesterOrigin] = useState('https://d2d-kirana-hub.netlify.app');
  const [lines, setLines] = useState<DraftLine[]>(makeLowStockPreset);
  const [selectedQuoteId, setSelectedQuoteId] = useState('');
  const [extraDiscountText, setExtraDiscountText] = useState('3');
  const [rationale, setRationale] = useState('Comparing against competing wholesaler quotation.');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [humanApproved, setHumanApproved] = useState(false);
  const [allowPartial, setAllowPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    readonly tone: 'ok' | 'warn' | 'danger';
    readonly text: string;
  } | null>(null);

  useEffect(() => {
    if (quotes.length === 0) {
      setSelectedQuoteId('');
      return;
    }
    const stillExists = quotes.some((q) => q.quoteId === selectedQuoteId);
    if (!stillExists) {
      const newest = quotes[0];
      if (newest) {
        setSelectedQuoteId(newest.quoteId);
        setIdempotencyKey(`PO-${newest.quoteId}-01`);
      }
    }
  }, [quotes, selectedQuoteId]);

  const selectedQuote = quotes.find((q) => q.quoteId === selectedQuoteId) ?? null;

  const handleSelectQuote = (quoteId: string) => {
    setSelectedQuoteId(quoteId);
    setIdempotencyKey(`PO-${quoteId}-01`);
    setHumanApproved(false);
  };

  const handleLineChange = (rowId: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((line) => (line.rowId === rowId ? { ...line, ...patch } : line)));
  };

  const handleAddLine = () => {
    const firstSku = catalogue[0];
    if (!firstSku) return;
    setLines((prev) => [
      ...prev,
      { rowId: `row-${Date.now()}`, productId: firstSku.productId, quantityText: '10' },
    ]);
  };

  const handleRemoveLine = (rowId: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((line) => line.rowId !== rowId) : prev));
  };

  const handleSubmitQuote = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const outcome = await onGenerateQuote({
        requestId: `REQ-${Date.now().toString(36).toUpperCase()}`,
        requesterOrigin: requesterOrigin.trim(),
        lines: lines.map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantityText),
        })),
      });
      if (!outcome.ok) {
        setFeedback({ tone: 'danger', text: outcome.error });
        return;
      }
      setSelectedQuoteId(outcome.value.quoteId);
      setIdempotencyKey(`PO-${outcome.value.quoteId}-01`);
      setHumanApproved(false);
      setFeedback({
        tone: outcome.value.availabilityStatus === 'complete' ? 'ok' : 'warn',
        text: `Issued ${outcome.value.quoteId}: ${outcome.value.availabilityStatus.toUpperCase()} \u2014 ${formatINR(outcome.value.finalTotal)} (${outcome.value.supplierNote})`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCounter = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const outcome = await onCounterOffer(
        {
          quoteId: selectedQuoteId,
          extraDiscountPercent: Number(extraDiscountText),
          rationale: rationale.trim(),
        },
        requesterOrigin.trim() || null,
      );
      if (!outcome.ok) {
        setFeedback({ tone: 'danger', text: outcome.error });
        return;
      }
      const res = outcome.value;
      setFeedback({
        tone: res.status === 'accepted' ? 'ok' : res.status === 'countered' ? 'warn' : 'danger',
        text: `${res.status.toUpperCase()}: ${res.reason} Revised total: ${formatINR(res.updatedQuote.finalTotal)}.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReserve = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const outcome = await onReserve({
        quoteId: selectedQuoteId,
        idempotencyKey: idempotencyKey.trim(),
        requesterOrigin: requesterOrigin.trim(),
        humanApproved,
        allowPartialFulfillment: allowPartial,
      });
      if (!outcome.ok) {
        setFeedback({ tone: 'danger', text: outcome.error });
        return;
      }
      const { receipt, idempotentReplay } = outcome.value;
      if (idempotentReplay) {
        setFeedback({
          tone: 'warn',
          text: `Idempotent replay: returned existing receipt ${receipt.orderId} without deducting stock again.`,
        });
      } else {
        setFeedback({
          tone: 'ok',
          text: `Confirmed ${receipt.orderId} (${formatINR(receipt.totalAmount)}). Live stock updated.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="workbench" className="d2d-card" aria-labelledby="workbench-heading">
      <div className="ws-section-head" style={{ marginBottom: 14 }}>
        <div>
          <span className="ws-section-kicker">Direct Domain Runner</span>
          <h2 id="workbench-heading" className="ws-section-title" style={{ fontSize: '1.5rem' }}>
            Local Action Workbench
          </h2>
          <p className="ws-section-desc">
            Run deterministic pricing, margin-floor negotiation, and idempotent stock reservations directly on this origin.
          </p>
        </div>

        <div className="ws-segmented" role="tablist" aria-label="Workbench actions">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'quote'}
            className={`ws-seg-btn ${activeTab === 'quote' ? 'ws-seg-btn-active' : ''}`}
            onClick={() => setActiveTab('quote')}
          >
            1. Generate Quote
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'counter'}
            className={`ws-seg-btn ${activeTab === 'counter' ? 'ws-seg-btn-active' : ''}`}
            onClick={() => setActiveTab('counter')}
          >
            2. Counter-Offer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reserve'}
            className={`ws-seg-btn ${activeTab === 'reserve' ? 'ws-seg-btn-active' : ''}`}
            onClick={() => setActiveTab('reserve')}
          >
            3. Approve &amp; Reserve
          </button>
        </div>
      </div>

      {feedback ? (
        <div className={`ws-alert ws-alert-${feedback.tone}`} role="status">
          <Icon name={feedback.tone === 'ok' ? 'check' : 'alert'} size={16} />
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <div className="ws-wb-body">
        <label className="ws-field">
          <span className="ws-field-label">Requester Origin</span>
          <input
            type="text"
            className="ws-input mono"
            value={requesterOrigin}
            onChange={(e) => setRequesterOrigin(e.target.value)}
            placeholder="https://d2d-kirana-hub.netlify.app"
          />
        </label>

        {activeTab === 'quote' ? (
          <>
            <div className="ws-confirm-row">
              <button type="button" className="d2d-btn d2d-btn-secondary" onClick={() => setLines(makeLowStockPreset())}>
                Load Oil 30 + Rice 20
              </button>
              <button type="button" className="d2d-btn d2d-btn-secondary" onClick={() => setLines(makeCementShortfallPreset())}>
                Load Cement 30 Shortfall
              </button>
              <button type="button" className="d2d-btn d2d-btn-ghost" onClick={handleAddLine}>
                <Icon name="plus" size={14} /> Add SKU Line
              </button>
            </div>

            {lines.map((line) => (
              <div key={line.rowId} className="ws-line-row">
                <select
                  className="ws-input"
                  value={line.productId}
                  onChange={(e) => handleLineChange(line.rowId, { productId: e.target.value })}
                  aria-label="Product SKU"
                >
                  {catalogue.map((sku) => (
                    <option key={sku.productId} value={sku.productId}>
                      {sku.productId} &mdash; {sku.name} (avail: {sku.availableQuantity})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  className="ws-input tabular"
                  style={{ textAlign: 'right' }}
                  value={line.quantityText}
                  onChange={(e) => handleLineChange(line.rowId, { quantityText: e.target.value })}
                  aria-label="Requested quantity"
                />
                <button
                  type="button"
                  className="d2d-btn d2d-btn-ghost"
                  onClick={() => handleRemoveLine(line.rowId)}
                  disabled={lines.length === 1}
                  aria-label="Remove SKU line"
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            ))}

            <div>
              <button type="button" className="d2d-btn d2d-btn-primary" disabled={busy} onClick={handleSubmitQuote}>
                {busy ? 'Calculating...' : 'Generate Wholesale Quote'}
                <Icon name="arrowRight" size={15} />
              </button>
            </div>
          </>
        ) : null}

        {activeTab === 'counter' ? (
          quotes.length === 0 ? (
            <div className="ws-empty">Generate a quotation first to evaluate a counter-offer.</div>
          ) : (
            <>
              <div className="ws-field-grid">
                <label className="ws-field">
                  <span className="ws-field-label">Target Quotation</span>
                  <select className="ws-input" value={selectedQuoteId} onChange={(e) => handleSelectQuote(e.target.value)}>
                    {quotes.map((q) => (
                      <option key={q.quoteId} value={q.quoteId}>
                        {q.quoteId} &mdash; {formatINR(q.finalTotal)} ({q.availabilityStatus} &middot; CO: {q.counterOfferStatus})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ws-field">
                  <span className="ws-field-label">Extra Discount Request (1&ndash;5 pp)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="ws-input tabular"
                    value={extraDiscountText}
                    onChange={(e) => setExtraDiscountText(e.target.value)}
                  />
                </label>
              </div>
              <label className="ws-field">
                <span className="ws-field-label">Negotiation Rationale</span>
                <input type="text" className="ws-input" value={rationale} onChange={(e) => setRationale(e.target.value)} />
              </label>
              <div>
                <button type="button" className="d2d-btn d2d-btn-primary" disabled={busy || !selectedQuoteId} onClick={handleSubmitCounter}>
                  {busy ? 'Evaluating...' : 'Evaluate Counter-Offer'}
                </button>
              </div>
            </>
          )
        ) : null}

        {activeTab === 'reserve' ? (
          quotes.length === 0 ? (
            <div className="ws-empty">Generate a quotation first before reserving stock.</div>
          ) : (
            <>
              <div className="ws-field-grid">
                <label className="ws-field">
                  <span className="ws-field-label">Quotation to Reserve</span>
                  <select className="ws-input" value={selectedQuoteId} onChange={(e) => handleSelectQuote(e.target.value)}>
                    {quotes.map((q) => (
                      <option key={q.quoteId} value={q.quoteId}>
                        {q.quoteId} &mdash; {formatINR(q.finalTotal)} ({q.availabilityStatus})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ws-field">
                  <span className="ws-field-label">Idempotency Key</span>
                  <input
                    type="text"
                    className="ws-input mono"
                    value={idempotencyKey}
                    onChange={(e) => setIdempotencyKey(e.target.value)}
                  />
                </label>
              </div>

              {selectedQuote ? (
                <div className="ws-summary-strip">
                  <div>
                    <span className="ws-meta-label">List Subtotal</span>
                    <div className="tabular">{formatINR(selectedQuote.listSubtotal)}</div>
                  </div>
                  <div>
                    <span className="ws-meta-label">Discount</span>
                    <div className="tabular">-{formatINR(selectedQuote.discountAmount)}</div>
                  </div>
                  <div>
                    <span className="ws-meta-label">Final Payable</span>
                    <div className="tabular" style={{ fontWeight: 700 }}>{formatINR(selectedQuote.finalTotal)}</div>
                  </div>
                  <div>
                    <span className="ws-meta-label">Availability</span>
                    <div style={{ fontWeight: 700, textTransform: 'capitalize' }}>{selectedQuote.availabilityStatus}</div>
                  </div>
                </div>
              ) : null}

              <label className="ws-checkbox">
                <input type="checkbox" checked={allowPartial} onChange={(e) => setAllowPartial(e.target.checked)} />
                <span>Allow partial fulfilment if a SKU lacks full requested quantity</span>
              </label>

              <label className="ws-checkbox ws-checkbox-approve">
                <input type="checkbox" checked={humanApproved} onChange={(e) => setHumanApproved(e.target.checked)} />
                <span>Approve this irreversible stock reservation on this supplier origin</span>
              </label>

              <div className="ws-confirm-row">
                <button
                  type="button"
                  className="d2d-btn d2d-btn-ok"
                  disabled={busy || !selectedQuoteId || !humanApproved}
                  onClick={handleSubmitReserve}
                >
                  <Icon name="shield" size={15} />
                  {busy ? 'Reserving...' : 'Approve & Reserve Stock'}
                </button>
                {!humanApproved ? (
                  <span className="ws-kpi-foot">Confirm approval above to unlock reservation.</span>
                ) : null}
              </div>
            </>
          )
        ) : null}
      </div>
    </section>
  );
}