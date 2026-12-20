import { useState } from 'react';
import { formatINR } from '@dukaan/commerce-domain';
import type { OrderReceipt } from '@dukaan/commerce-domain';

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
    <section className="panel" aria-labelledby="orders-heading">
      <div className="panel-header">
        <div>
          <h2 id="orders-heading">Reserved Orders</h2>
          <p className="panel-subtitle">
            Confirmed reservations newest first. Each receipt carries a canonical SHA-256 digest
            (not a cryptographic digital signature).
          </p>
        </div>
        <span className="badge badge-emerald tabular">{receipts.length} order(s)</span>
      </div>

      {receipts.length === 0 ? (
        <div className="empty-state">
          No stock has been reserved yet. Approve a quotation in the workbench to commit an order
          and issue a receipt.
        </div>
      ) : (
        <div className="orders-list">
          {receipts.map((receipt) => {
            const checkStatus = checks[receipt.orderId];
            return (
              <article key={receipt.orderId} className="order-card">
                <div className="order-top">
                  <div className="badge-row">
                    <code className="order-id">{receipt.orderId}</code>
                    <span className="badge badge-emerald">Confirmed</span>
                    <span className="badge badge-muted">Idem: {receipt.idempotencyKey}</span>
                  </div>
                  <div className="order-total tabular">{formatINR(receipt.totalAmount)}</div>
                </div>

                <div className="order-meta">
                  <span>
                    Requester: <code className="inline-code">{receipt.requesterOrigin}</code>
                  </span>
                  <span>Quote: {receipt.quoteId}</span>
                  <span>Delivery: {receipt.deliveryLabel}</span>
                  <span>{new Date(receipt.reservedAt).toLocaleString('en-IN')}</span>
                </div>

                <div className="order-lines">
                  {receipt.lines.map((line) => (
                    <div key={line.productId} className="order-line tabular">
                      <span>
                        {line.productName} ({line.quantity} {line.unit})
                      </span>
                      <span>
                        {formatINR(line.discountedUnitPrice)} × {line.quantity} ={' '}
                        {formatINR(line.lineSubtotal)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="digest-row">
                  <div className="digest-info">
                    <span className="meta-label">
                      Receipt Integrity ({receipt.integrityType} — digest only)
                    </span>
                    <code className="hash-code">{receipt.receiptDigestSha256}</code>
                  </div>
                  <div className="digest-actions">
                    {checkStatus === 'verified' ? (
                      <span className="badge badge-emerald">Digest Verified</span>
                    ) : checkStatus === 'tampered' ? (
                      <span className="badge badge-danger">Digest Mismatch</span>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleVerify(receipt)}
                    >
                      Verify Digest
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
