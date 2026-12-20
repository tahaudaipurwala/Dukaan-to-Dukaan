import type { WholesalerActivityEntry } from '../types/wholesaler.js';

interface ActivityLogPanelProps {
  readonly entries: readonly WholesalerActivityEntry[];
}

function badgeClassForCategory(category: WholesalerActivityEntry['category']): string {
  switch (category) {
    case 'reservation':
      return 'badge badge-emerald';
    case 'quote':
      return 'badge badge-amber';
    case 'counter_offer':
      return 'badge badge-neutral';
    case 'error':
      return 'badge badge-danger';
    default:
      return 'badge badge-muted';
  }
}

export function ActivityLogPanel({ entries }: ActivityLogPanelProps) {
  return (
    <section className="panel" aria-labelledby="activity-heading">
      <div className="panel-header">
        <div>
          <h2 id="activity-heading">Incoming Business Activity</h2>
          <p className="panel-subtitle">
            Chronological log of real actions processed against this supplier origin. Zero
            synthetic feed items.
          </p>
        </div>
        <span className="badge badge-neutral tabular">{entries.length} event(s)</span>
      </div>

      {entries.length === 0 ? (
        <div className="empty-state">
          No actions recorded yet. Run a quote, counter-offer, or reservation in the Local Action
          Workbench above to generate real entries.
        </div>
      ) : (
        <ul className="activity-list">
          {entries.map((entry) => (
            <li key={entry.id} className="activity-item">
              <div className="activity-top">
                <div className="badge-row">
                  <span className={badgeClassForCategory(entry.category)}>
                    {entry.category.replace('_', ' ')}
                  </span>
                  <span className="badge badge-muted">{entry.source}</span>
                  {entry.requesterOrigin ? (
                    <code className="inline-code">{entry.requesterOrigin}</code>
                  ) : null}
                </div>
                <time className="timestamp tabular" dateTime={entry.timestamp}>
                  {new Date(entry.timestamp).toLocaleString('en-IN')}
                </time>
              </div>
              <p className="activity-summary">{entry.summary}</p>
              <details className="json-details">
                <summary>Inspect structured JSON payload</summary>
                <pre className="json-pre">{entry.detailJson}</pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
