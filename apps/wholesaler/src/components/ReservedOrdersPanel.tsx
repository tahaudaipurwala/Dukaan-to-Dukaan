import { useState } from 'react';
import { formatINR } from '@dukaan/commerce-domain';
import type { OrderReceipt } from '@dukaan/commerce-domain';
import { Icon } from './Icons.js';

interface ReservedOrdersPanelProps {
  readonly receipts: readonly OrderReceipt[];
  readonly onVerifyDigest: (receipt: OrderReceipt) => Promise<boolean>;
}

export function ReservedOrdersPanel({ receipts, onVerifyDigest }: ReservedOrdersPanelProps) {
  const [checks, setChecks] = useState<Readonly<Record<string, 'verified' | 'tampered'>>>({});

  const handleVerify = async (receipt: OrderReceipt) => {
    const valid = await onVerifyDigest(receipt);
    setChecks((prev) => ({
      ...prev,
      [receipt.orderId]: valid ? 'verified' : 'tampered',
    }));
  };

  return (
    <article className="d2d-card" aria-labelledby="orders-heading">
      <div className="ws-kpi-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 id="orders-heading" style={{ fontSize: '1.25rem' }}>Reserved Orders</h2>
          <p className="ws-section-desc" style={{ fontSize: '0.84rem' }}>
            Confirmed reservations carrying a canonical SHA-256 digest (digest only, not a signature).
          </p>
        </div>
        <span className="d2d-badge d2d-badge-ok tabular">{receipts.length} order(s)</span>
      </div>

      {receipts.length === 0 ? (
        <div className="ws-empty">
          <div className="d2d-skeleton" style={{ height: 16, width: '48%' }} />
          <div className="d2d-skeleton" style={{ height: 12, width: '78%' }} />
          <span>No stock reserved yet. Approve a quotation above to commit an order.</span>
        </div>
      ) : (
        <div className="ws-list">
          {receipts.map((receipt) => {
            const status = checks[receipt.orderId];
            return (
              <div key={receipt.orderId} className="ws-item-card">
                <div className="ws-item-top">
                  <div className="ws-badge-row">
                    <code className="ws-code-chip" style={{ fontWeight: 700 }}>{receipt.orderId}</code>
                    <span className="d2d-badge d2d-badge-ok">Confirmed</span>
                  </div>
                  <span className="ws-order-total tabular">{formatINR(receipt.totalAmount)}</span>
                </div>

                <div className="ws-kpi-foot tabular">
                  Requester <code className="ws-code-chip">{receipt.requesterOrigin}</code> &middot; {receipt.deliveryLabel}
                </div>

                <div className="ws-order-lines">
                  {receipt.lines.map((line) => (
                    <div key={line.productId} className="ws-order-line tabular">
                      <span>{line.productName} ({line.quantity} {line.unit})</span>
                      <span>{formatINR(line.discountedUnitPrice)} &times; {line.quantity} = {formatINR(line.lineSubtotal)}</span>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="ws-meta-label">SHA-256 Receipt Digest</span>
                  <code className="ws-hash">{receipt.receiptDigestSha256}</code>
                </div>

                <div className="ws-confirm-row">
                  <button type="button" className="d2d-btn d2d-btn-secondary" style={{ minHeight: 34, padding: '0 12px' }} onClick={() => handleVerify(receipt)}>
                    <Icon name="shield" size={14} /> Verify Digest
                  </button>
                  {status === 'verified' ? (
                    <span className="d2d-badge d2d-badge-ok">Digest Verified</span>
                  ) : status === 'tampered' ? (
                    <span className="d2d-badge d2d-badge-danger">Digest Mismatch</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}