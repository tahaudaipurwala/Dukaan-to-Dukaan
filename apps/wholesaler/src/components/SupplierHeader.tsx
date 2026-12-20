import { useState } from 'react';
import type { SupplierProfile } from '@dukaan/commerce-domain';
import type { ProfileDescriptor } from '../profiles/index.js';
import type { WholesalerStorageStatus } from '../types/wholesaler.js';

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

  return (
    <header className="supplier-header">
      <div className="header-top">
        <div className="identity-block">
          <div className="badge-row">
            <span className="badge badge-amber">{descriptor.shortBadge}</span>
            <span className="badge badge-neutral">Origin: {profile.supplierOrigin}</span>
            <span className="badge badge-online">Dashboard Online</span>
          </div>
          <h1>{profile.businessName}</h1>
          <p className="subtitle">{descriptor.positioning}</p>
        </div>

        <div className="header-actions">
          {!confirmingReset ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConfirmingReset(true)}
            >
              Reset Demo State
            </button>
          ) : (
            <div className="confirm-group">
              <span className="confirm-text">Restore seed stock &amp; clear logs?</span>
              <button type="button" className="btn btn-danger" onClick={handleConfirmReset}>
                Confirm Reset
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmingReset(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="meta-strip">
        <div className="meta-item">
          <span className="meta-label">Agent Identity</span>
          <code className="meta-code">{profile.agentName}</code>
        </div>
        <div className="meta-item">
          <span className="meta-label">Network Name (Planned)</span>
          <code className="meta-code">{descriptor.networkName}</code>
        </div>
        <div className="meta-item">
          <span className="meta-label">Published Manifest</span>
          <span className="badge badge-muted">
            {descriptor.manifestPath} (Pending Phase 4)
          </span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Persistence</span>
          <span
            className={`badge ${
              storageStatus.backend === 'indexeddb' ? 'badge-emerald' : 'badge-danger'
            }`}
          >
            {storageStatus.backend === 'indexeddb' ? 'IndexedDB (Demo Local)' : 'Memory Fallback'}
            {storageStatus.locksEnabled ? ' · Web Locks' : ''}
            {storageStatus.crossTabSync ? ' · Same-Origin Sync' : ''}
          </span>
        </div>
      </div>

      {storageStatus.warning ? (
        <div className="alert alert-danger" role="alert">
          {storageStatus.warning}
        </div>
      ) : null}

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Catalogue SKUs</span>
          <span className="kpi-value tabular">{catalogueCount}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Delivery Window</span>
          <span className="kpi-value kpi-value-text">{profile.deliveryLabel}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Reliability Score</span>
          <span className="kpi-value tabular">
            {(profile.reliabilityScore * 100).toFixed(0)}%
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Incoming Requests</span>
          <span className="kpi-value tabular">{incomingRequestCount}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Confirmed Reservations</span>
          <span className="kpi-value tabular kpi-emerald">{reservationCount}</span>
        </div>
      </div>
    </header>
  );
}
