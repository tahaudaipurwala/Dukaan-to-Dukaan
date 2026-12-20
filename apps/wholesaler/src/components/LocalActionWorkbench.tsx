import { useEffect, useState } from 'react';
import { formatINR } from '@dukaan/commerce-domain';
import type {
  CounterOfferResult,
  SupplierQuote,
  SupplierSku,
} from '@dukaan/commerce-domain';
import { DEMO_RETAIL_ORIGIN } from '@dukaan/test-fixtures';
import type { ReservationOutcomeValue } from '../reservations/index.js';
import type { WholesalerCommandResult } from '../types/wholesaler.js';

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
  const [requesterOrigin, setRequesterOrigin] = useState(DEMO_RETAIL_ORIGIN);
  const [lines, setLines] = useState<DraftLine[]>(makeLowStockPreset);
  const [selectedQuoteId, setSelectedQuoteId] = useState('');
  const [extraDiscountText, setExtraDiscountText] = useState('3');
  const [rationale, setRationale] = useState('Comparing against competing wholesaler offer.');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [humanApproved, setHumanApproved] = useState(false);
  const [allowPartial, setAllowPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    readonly tone: 'success' | 'warning' | 'error';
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
    if (!firstSku) {
      return;
    }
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
      const payload = {
        requestId: `REQ-${Date.now().toString(36).toUpperCase()}`,
        requesterOrigin: requesterOrigin.trim(),
        lines: lines.map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantityText),
        })),
      };
      const outcome = await onGenerateQuote(payload);
      if (!outcome.ok) {
        setFeedback({ tone: 'error', text: outcome.error });
        return;
      }
      setSelectedQuoteId(outcome.value.quoteId);
      setIdempotencyKey(`PO-${outcome.value.quoteId}-01`);
      setHumanApproved(false);
      setFeedback({
        tone: outcome.value.availabilityStatus === 'complete' ? 'success' : 'warning',
        text: `Generated ${outcome.value.quoteId}: ${outcome.value.availabilityStatus.toUpperCase()} — ${formatINR(outcome.value.finalTotal)} (${outcome.value.supplierNote})`,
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
        setFeedback({ tone: 'error', text: outcome.error });
        return;
      }
      const res = outcome.value;
      setFeedback({
        tone:
          res.status === 'accepted'
            ? 'success'
            : res.status === 'countered'
              ? 'warning'
              : 'error',
        text: `${res.status.toUpperCase()}: ${res.reason} New total: ${formatINR(res.updatedQuote.finalTotal)}.`,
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
        setFeedback({ tone: 'error', text: outcome.error });
        return;
      }
      const { receipt, idempotentReplay } = outcome.value;
      if (idempotentReplay) {
        setFeedback({
          tone: 'warning',
          text: `Idempotent replay: returned existing receipt ${receipt.orderId} without decrementing stock a second time.`,
        });
      } else {
        setFeedback({
          tone: 'success',
          text: `Confirmed ${receipt.orderId} (${formatINR(receipt.totalAmount)}). Live stock decremented.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="workbench-heading">
      <div className="panel-header">
        <div>
          <div className="badge-row">
            <h2 id="workbench-heading">Local Action Workbench</h2>
            <span className="badge badge-muted">Phase 3 · Direct Domain Execution</span>
          </div>
          <p className="panel-subtitle">
            Exercises real wholesaler pricing, margin-floor negotiation, and reservation code
            directly on this origin. Cross-origin agent calls arrive in Phases 4 &amp; 7.
          </p>
        </div>

        <div className="segmented" role="tablist" aria-label="Workbench actions">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'quote'}
            className={`seg-btn ${activeTab === 'quote' ? 'seg-btn-active' : ''}`}
            onClick={() => setActiveTab('quote')}
          >
            1. Generate Quote
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'counter'}
            className={`seg-btn ${activeTab === 'counter' ? 'seg-btn-active' : ''}`}
            onClick={() => setActiveTab('counter')}
          >
            2. Counter-Offer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reserve'}
            className={`seg-btn ${activeTab === 'reserve' ? 'seg-btn-active' : ''}`}
            onClick={() => setActiveTab('reserve')}
          >
            3. Approve &amp; Reserve
          </button>
        </div>
      </div>

      {feedback ? (
        <div
          className={`alert ${
            feedback.tone === 'success'
              ? 'alert-success'
              : feedback.tone === 'warning'
                ? 'alert-warning'
                : 'alert-danger'
          }`}
          role="status"
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="field-row">
        <label className="field">
          <span className="field-label">Requester Origin</span>
          <input
            type="text"
            className="input"
            value={requesterOrigin}
            onChange={(e) => setRequesterOrigin(e.target.value)}
            placeholder="http://localhost:4173"
          />
        </label>
      </div>

      {activeTab === 'quote' ? (
        <div className="workbench-body">
          <div className="preset-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setLines(makeLowStockPreset())}
            >
              Load Retail Low-Stock Preset (Oil 30 + Rice 20)
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setLines(makeCementShortfallPreset())}
            >
              Load Cement 30-Bag Shortfall Test
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleAddLine}>
              + Add SKU Line
            </button>
          </div>

          <div className="line-editor">
            {lines.map((line) => (
              <div key={line.rowId} className="line-row">
                <select
                  className="input"
                  value={line.productId}
                  onChange={(e) => handleLineChange(line.rowId, { productId: e.target.value })}
                  aria-label="Product SKU"
                >
                  {catalogue.map((sku) => (
                    <option key={sku.productId} value={sku.productId}>
                      {sku.productId} — {sku.name} (avail: {sku.availableQuantity})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  className="input qty-input tabular"
                  value={line.quantityText}
                  onChange={(e) => handleLineChange(line.rowId, { quantityText: e.target.value })}
                  placeholder="Qty"
                  aria-label="Requested quantity"
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleRemoveLine(line.rowId)}
                  disabled={lines.length === 1}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="action-bar">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={handleSubmitQuote}
            >
              {busy ? 'Calculating...' : 'Generate Wholesale Quote'}
            </button>
          </div>
        </div>
      ) : null}

      {activeTab === 'counter' ? (
        <div className="workbench-body">
          {quotes.length === 0 ? (
            <p className="empty-inline">Generate a quotation first to evaluate a counter-offer.</p>
          ) : (
            <>
              <div className="field-grid">
                <label className="field">
                  <span className="field-label">Target Quotation</span>
                  <select
                    className="input"
                    value={selectedQuoteId}
                    onChange={(e) => handleSelectQuote(e.target.value)}
                  >
                    {quotes.map((q) => (
                      <option key={q.quoteId} value={q.quoteId}>
                        {q.quoteId} — {formatINR(q.finalTotal)} ({q.availabilityStatus} · CO:{' '}
                        {q.counterOfferStatus})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Requested Extra Discount (1-5 pp)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input tabular"
                    value={extraDiscountText}
                    onChange={(e) => setExtraDiscountText(e.target.value)}
                  />
                </label>
              </div>

              <label className="field">
                <span className="field-label">Negotiation Rationale</span>
                <input
                  type="text"
                  className="input"
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                />
              </label>

              <div className="action-bar">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !selectedQuoteId}
                  onClick={handleSubmitCounter}
                >
                  {busy ? 'Evaluating...' : 'Evaluate Counter-Offer'}
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}

      {activeTab === 'reserve' ? (
        <div className="workbench-body">
          {quotes.length === 0 ? (
            <p className="empty-inline">Generate a quotation first before reserving stock.</p>
          ) : (
            <>
              <div className="field-grid">
                <label className="field">
                  <span className="field-label">Quotation to Reserve</span>
                  <select
                    className="input"
                    value={selectedQuoteId}
                    onChange={(e) => handleSelectQuote(e.target.value)}
                  >
                    {quotes.map((q) => (
                      <option key={q.quoteId} value={q.quoteId}>
                        {q.quoteId} — {formatINR(q.finalTotal)} ({q.availabilityStatus})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Idempotency Key (reuse to test replay)</span>
                  <input
                    type="text"
                    className="input mono"
                    value={idempotencyKey}
                    onChange={(e) => setIdempotencyKey(e.target.value)}
                  />
                </label>
              </div>

              {selectedQuote ? (
                <div className="quote-summary-box">
                  <div className="quote-summary-grid">
                    <div>
                      <span className="meta-label">List Subtotal</span>
                      <div className="tabular">{formatINR(selectedQuote.listSubtotal)}</div>
                    </div>
                    <div>
                      <span className="meta-label">Total Discount</span>
                      <div className="tabular">-{formatINR(selectedQuote.discountAmount)}</div>
                    </div>
                    <div>
                      <span className="meta-label">Final Payable</span>
                      <div className="tabular cell-strong">
                        {formatINR(selectedQuote.finalTotal)}
                      </div>
                    </div>
                    <div>
                      <span className="meta-label">Availability</span>
                      <div className="cell-strong">{selectedQuote.availabilityStatus}</div>
                    </div>
                  </div>
                </div>
              ) : null}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={allowPartial}
                  onChange={(e) => setAllowPartial(e.target.checked)}
                />
                <span>Allow partial fulfilment if a line has insufficient stock</span>
              </label>

              <label className="checkbox-row checkbox-approval">
                <input
                  type="checkbox"
                  checked={humanApproved}
                  onChange={(e) => setHumanApproved(e.target.checked)}
                />
                <span>
                  I explicitly approve this irreversible stock reservation on this supplier origin.
                </span>
              </label>

              <div className="action-bar">
                <button
                  type="button"
                  className="btn btn-emerald"
                  disabled={busy || !selectedQuoteId || !humanApproved}
                  onClick={handleSubmitReserve}
                >
                  {busy ? 'Reserving...' : 'Approve & Reserve Stock'}
                </button>
                {!humanApproved ? (
                  <span className="hint-text">
                    Check explicit approval above to unlock reservation.
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
