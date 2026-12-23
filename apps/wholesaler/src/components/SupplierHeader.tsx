import { useState } from 'react';
import type { SupplierProfile } from '@dukaan/commerce-domain';
import type { ProfileDescriptor } from '../profiles/index.js';
import { formatTierRange } from '../pricing/index.js';
import type { WholesalerStorageStatus } from '../types/wholesaler.js';
import { Icon } from './Icons.js';
import { Tilt3DCard } from './Tilt3DCard.js';

interface SupplierHeaderProps {
  readonly profile: SupplierProfile;
  readonly descriptor: ProfileDescriptor;
  readonly catalogueCount: number;
  readonly incomingRequestCount: number;
  readonly reservationCount: number;
  readonly storageStatus: WholesalerStorageStatus;
  readonly onResetDemo: () => Promise<void>;
}

export function SupplierHeader({
  profile,
  descriptor,
  catalogueCount,
  incomingRequestCount,
  reservationCount,
  storageStatus,
  onResetDemo,
}: SupplierHeaderProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  const handleConfirmReset = async () => {
    await onResetDemo();
    setConfirmingReset(false);
  };

  const relPct = Math.round(profile.reliabilityScore * 100);
  const ringRadius = 30;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - profile.reliabilityScore);
  const sortedTiers = [...profile.discountTiers].sort((a, b) => a.minQuantity - b.minQuantity);

  return (
    <section aria-label="Supplier overview">
      <div className="ws-hero-bento">
        <div className="ws-hero-card">
          <div className="ws-hero-copy">
            <div className="ws-badge-row">
              <span className="d2d-badge d2d-badge-brand">
                <Icon name={profile.supplierId === 'SUPPLIER_BETA' ? 'truck' : 'warehouse'} size={12} />
                {descriptor.shortBadge}
              </span>
              <span className="d2d-badge d2d-badge-neutral mono tabular">{profile.supplierOrigin}</span>
              <span className="d2d-badge d2d-badge-ok">Origin Active</span>
            </div>

            <h1 className="ws-hero-title">{profile.businessName}</h1>
            <p className="ws-hero-lead">{descriptor.positioning}</p>

            <div className="ws-confirm-row" style={{ marginTop: 4 }}>
              <a href="#workbench" className="d2d-btn d2d-btn-primary">
                Run Quote Workbench <Icon name="arrowRight" size={16} />
              </a>
              <a href={descriptor.manifestPath} target="_blank" rel="noreferrer" className="d2d-btn d2d-btn-secondary">
                Inspect Manifest <Icon name="externalLink" size={14} />
              </a>
              {!confirmingReset ? (
                <button type="button" className="d2d-btn d2d-btn-ghost" onClick={() => setConfirmingReset(true)}>
                  <Icon name="refresh" size={14} /> Reset Demo
                </button>
              ) : (
                <div className="ws-confirm-row">
                  <button type="button" className="d2d-btn d2d-btn-danger" onClick={handleConfirmReset}>
                    Confirm Reset
                  </button>
                  <button type="button" className="d2d-btn d2d-btn-ghost" onClick={() => setConfirmingReset(false)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="ws-meta-grid">
            <div className="ws-meta-item">
              <span className="ws-meta-label">Agent Identity</span>
              <code className="ws-meta-value">{profile.agentName}</code>
            </div>
            <div className="ws-meta-item">
              <span className="ws-meta-label">Published Network</span>
              <code className="ws-meta-value">{descriptor.networkName}</code>
            </div>
            <div className="ws-meta-item">
              <span className="ws-meta-label">Manifest Endpoint</span>
              <a href={descriptor.manifestPath} target="_blank" rel="noreferrer" className="ws-meta-value">
                {descriptor.manifestPath} (Live)
              </a>
            </div>
            <div className="ws-meta-item">
              <span className="ws-meta-label">Browser Persistence</span>
              <span className={`d2d-badge ${storageStatus.backend === 'indexeddb' ? 'd2d-badge-ok' : 'd2d-badge-danger'}`}>
                {storageStatus.backend === 'indexeddb' ? 'IndexedDB Local' : 'Memory Fallback'}
                {storageStatus.locksEnabled ? ' \u00B7 Locks' : ''}
                {storageStatus.crossTabSync ? ' \u00B7 Tab Sync' : ''}
              </span>
            </div>
          </div>
        </div>

        <Tilt3DCard className="ws-3d-shell" maxTiltDeg={6}>
          <div className="ws-3d-top">
            <span className="ws-meta-label">Supplier Telemetry Node</span>
            <span className="d2d-badge d2d-badge-brand tabular">{profile.deliveryLabel}</span>
          </div>

          <div className="ws-depth-card">
            <div className="ws-gauge-row">
              <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`Reliability score ${relPct}%`}>
                <circle cx="38" cy="38" r={ringRadius} fill="none" stroke="rgba(17,24,39,0.08)" strokeWidth="7" />
                <circle
                  cx="38"
                  cy="38"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--brand)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 38 38)"
                />
              </svg>
              <div className="ws-gauge-stat">
                <span className="ws-meta-label">Fulfilment Reliability</span>
                <span className="ws-gauge-big tabular">{relPct}%</span>
                <span className="ws-kpi-foot tabular">Target window: {profile.deliveryHours}h avg</span>
              </div>
            </div>
          </div>

          <div className="ws-depth-card">
            <span className="ws-meta-label">Published Bulk Discount Tiers</span>
            <div className="ws-tier-chips">
              {sortedTiers.map((tier) => (
                <span key={tier.minQuantity} className="d2d-badge d2d-badge-brand tabular">
                  {formatTierRange(tier)}: {tier.discountPercent}%
                </span>
              ))}
            </div>
          </div>
        </Tilt3DCard>
      </div>

      {storageStatus.warning ? (
        <div className="ws-alert ws-alert-danger" role="alert">
          <Icon name="alert" size={16} />
          <span>{storageStatus.warning}</span>
        </div>
      ) : null}

      <div className="ws-kpi-bento">
        <article className="d2d-card d2d-card-interactive ws-kpi-tile ws-kpi-featured">
          <div className="ws-kpi-head">
            <span className="ws-kpi-label">Confirmed Reservations</span>
            <span className="d2d-icon-badge d2d-icon-badge-sm d2d-icon-badge-ok">
              <Icon name="receipt" size={15} />
            </span>
          </div>
          <div className="ws-kpi-num tabular">{reservationCount}</div>
          <div className="ws-kpi-foot tabular">
            {incomingRequestCount} total incoming request(s) processed on this origin
          </div>
        </article>

        <article className="d2d-card d2d-card-interactive ws-kpi-tile">
          <div className="ws-kpi-head">
            <span className="ws-kpi-label">Active SKUs</span>
            <span className="d2d-icon-badge d2d-icon-badge-sm">
              <Icon name="package" size={15} />
            </span>
          </div>
          <div className="ws-kpi-num tabular">{catalogueCount}</div>
          <div className="ws-kpi-foot">INR wholesale list</div>
        </article>

        <article className="d2d-card d2d-card-interactive ws-kpi-tile">
          <div className="ws-kpi-head">
            <span className="ws-kpi-label">Dispatch ETA</span>
            <span className="d2d-icon-badge d2d-icon-badge-sm">
              <Icon name="clock" size={15} />
            </span>
          </div>
          <div className="ws-kpi-num tabular">{profile.deliveryHours}h</div>
          <div className="ws-kpi-foot">{profile.deliveryLabel}</div>
        </article>

        <article className="d2d-card d2d-card-interactive ws-kpi-tile">
          <div className="ws-kpi-head">
            <span className="ws-kpi-label">Requests</span>
            <span className="d2d-icon-badge d2d-icon-badge-sm">
              <Icon name="terminal" size={15} />
            </span>
          </div>
          <div className="ws-kpi-num tabular">{incomingRequestCount}</div>
          <div className="ws-kpi-foot">Logged actions</div>
        </article>
      </div>
    </section>
  );
}