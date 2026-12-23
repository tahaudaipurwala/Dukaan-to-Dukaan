import type { WholesalerActivityEntry } from '../types/wholesaler.js';
import { Icon } from './Icons.js';

interface ActivityLogPanelProps {
  readonly entries: readonly WholesalerActivityEntry[];
}

function badgeClass(category: WholesalerActivityEntry['category']): string {
  switch (category) {
    case 'reservation':
      return 'd2d-badge d2d-badge-ok';
    case 'quote':
      return 'd2d-badge d2d-badge-brand';
    case 'counter_offer':
      return 'd2d-badge d2d-badge-warn';
    case 'error':
      return 'd2d-badge d2d-badge-danger';
    default:
      return 'd2d-badge d2d-badge-neutral';
  }
}

export function ActivityLogPanel({ entries }: ActivityLogPanelProps) {
  return (
    <article className="d2d-card" aria-labelledby="activity-heading">
      <div className="ws-kpi-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 id="activity-heading" style={{ fontSize: '1.25rem' }}>Incoming Business Activity</h2>
          <p className="ws-section-desc" style={{ fontSize: '0.84rem' }}>
            Chronological log of real actions processed against this supplier origin.
          </p>
        </div>
        <span className="d2d-badge d2d-badge-neutral tabular">{entries.length} event(s)</span>
      </div>

      {entries.length === 0 ? (
        <div className="ws-empty">
          <div className="d2d-skeleton" style={{ height: 14, width: '58%' }} />
          <span>No actions recorded yet. Run a quote or reservation to emit live events.</span>
        </div>
      ) : (
        <ul className="ws-list">
          {entries.map((entry) => (
            <li key={entry.id} className="ws-item-card">
              <div className="ws-item-top">
                <div className="ws-badge-row">
                  <span className={badgeClass(entry.category)}>
                    {entry.category.replace('_', ' ')}
                  </span>
                  <span className="d2d-badge d2d-badge-neutral">{entry.source}</span>
                  {entry.requesterOrigin ? (
                    <code className="ws-code-chip">{entry.requesterOrigin}</code>
                  ) : null}
                </div>
                <time className="ws-kpi-foot tabular" dateTime={entry.timestamp}>
                  {new Date(entry.timestamp).toLocaleString('en-IN')}
                </time>
              </div>
              <p style={{ fontSize: '0.88rem', color: 'var(--ink-primary)' }}>{entry.summary}</p>
              <details className="ws-json-details">
                <summary>
                  <Icon name="terminal" size={13} /> Inspect JSON payload
                </summary>
                <pre className="ws-json-pre">{entry.detailJson}</pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}