import { useEffect, useMemo, useState } from 'react';
import type { RankingMode } from '../retailerService';
import { Icon } from './Icons';

type ScenarioId = 'balanced_vs_urgent' | 'cement_shortfall';

interface ScenarioStep {
  readonly label: string;
  readonly prompt: string;
}

const SCENARIOS: Readonly<Record<ScenarioId, {
  readonly title: string;
  readonly subtitle: string;
  readonly targetMode: RankingMode;
  readonly steps: readonly ScenarioStep[];
}>> = {
  balanced_vs_urgent: {
    title: 'Balanced vs Urgent (Oil + Rice)',
    subtitle: 'Compares complete supplier quotes in INR versus dispatch ETA.',
    targetMode: 'balanced',
    steps: [
      {
        label: '1. Audit low stock',
        prompt: 'Which SKUs are low on stock and how much should I reorder?',
      },
      {
        label: '2. Request live quotes',
        prompt: 'Ask Wholesaler Alpha and Wholesaler Beta to quote my current restock plan.',
      },
      {
        label: '3. Compare both modes',
        prompt: 'Compare the recorded quotes for a balanced order versus an urgent order.',
      },
    ],
  },
  cement_shortfall: {
    title: 'Shortfall Guard (Cement 30)',
    subtitle: 'Tests partial-fulfilment rejection so cheaper partial quotes never beat complete offers.',
    targetMode: 'balanced',
    steps: [
      {
        label: '1. Ask Alpha for 30 cement bags',
        prompt: 'Ask Wholesaler Alpha to check availability and quote 30 units of SKU-CEM-50KG.',
      },
      {
        label: '2. Ask Beta for 30 cement bags',
        prompt: 'Ask Wholesaler Beta to check availability and quote 30 units of SKU-CEM-50KG.',
      },
      {
        label: '3. Verify scope boundary',
        prompt: 'Check if I can pay a supplier online via UPI from here or cancel a reserved order.',
      },
    ],
  },
};

interface ManifestCheckState {
  readonly loaded: boolean;
  readonly error: string | null;
  readonly primary: string | null;
  readonly peerMode: string | null;
  readonly allowedPeers: readonly string[];
  readonly routerUrl: string | null;
}

interface DomAuditState {
  readonly externalScripts: number;
  readonly externalStyles: number;
  readonly urlHasKeyPattern: boolean;
  readonly keySlotNames: readonly string[];
  readonly storageReadable: boolean;
}

export interface JudgeModePanelProps {
  readonly skuCount: number;
  readonly lowStockCount: number;
  readonly supplierReplyCount: number;
  readonly quoteCount: number;
  readonly completeQuoteCount: number;
  readonly partialQuoteCount: number;
  readonly checksumError: string | null;
  readonly hasWinner: boolean;
  readonly winnerSummary: string | null;
  readonly rankMode: RankingMode;
  readonly poCount: number;
  readonly latestPoId: string | null;
  readonly stateVersion: number;
  readonly traceCount: number;
  readonly expectedThemeHex: string;
  readonly onLoadPrompt: (query: string) => void;
  readonly onSetRankMode: (mode: RankingMode) => void;
  readonly onResetDemo: () => void;
}

const URL_SECRET_PATTERN =
  /(gsk_[A-Za-z0-9]{10,}|sk-proj-[A-Za-z0-9_-]{10,}|sk-or-v1-[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{16,}|api[_-]?key=)/i;
const STORAGE_SLOT_PATTERN = /(otari|groq|openrouter|nsdeploy|agent|byok|key)/i;

export function JudgeModePanel(props: JudgeModePanelProps) {
  const {
    skuCount,
    lowStockCount,
    supplierReplyCount,
    quoteCount,
    completeQuoteCount,
    partialQuoteCount,
    checksumError,
    hasWinner,
    winnerSummary,
    rankMode,
    poCount,
    latestPoId,
    stateVersion,
    traceCount,
    expectedThemeHex,
    onLoadPrompt,
    onSetRankMode,
    onResetDemo,
  } = props;

  const [expanded, setExpanded] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('judge') === '1';
    } catch {
      return false;
    }
  });
  const [scenarioId, setScenarioId] = useState<ScenarioId>('balanced_vs_urgent');
  const [confirmReset, setConfirmReset] = useState(false);
  const [manifest, setManifest] = useState<ManifestCheckState>({
    loaded: false,
    error: null,
    primary: null,
    peerMode: null,
    allowedPeers: [],
    routerUrl: null,
  });
  const [domAudit, setDomAudit] = useState<DomAuditState>({
    externalScripts: 0,
    externalStyles: 0,
    urlHasKeyPattern: false,
    keySlotNames: [],
    storageReadable: true,
  });

  useEffect(() => {
    let cancelled = false;

    const runDomChecks = () => {
      const externalScripts = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).filter((el) => {
        try {
          return new URL(el.src, window.location.href).origin !== window.location.origin;
        } catch {
          return false;
        }
      }).length;

      const externalStyles = Array.from(
        document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]'),
      ).filter((el) => {
        try {
          return new URL(el.href, window.location.href).origin !== window.location.origin;
        } catch {
          return false;
        }
      }).length;

      const urlHasKeyPattern = URL_SECRET_PATTERN.test(
        `${window.location.search}${window.location.hash}`,
      );

      let storageReadable = true;
      const keySlotNames: string[] = [];
      try {
        for (const store of [window.localStorage, window.sessionStorage]) {
          for (let i = 0; i < store.length; i += 1) {
            const k = store.key(i);
            if (k && STORAGE_SLOT_PATTERN.test(k) && !keySlotNames.includes(k)) {
              keySlotNames.push(k);
            }
          }
        }
      } catch {
        storageReadable = false;
      }

      if (!cancelled) {
        setDomAudit({
          externalScripts,
          externalStyles,
          urlHasKeyPattern,
          keySlotNames: keySlotNames.slice(0, 8),
          storageReadable,
        });
      }
    };

    const runManifestCheck = async () => {
      try {
        const res = await fetch('/agent-manifest.json', { cache: 'no-store' });
        if (!res.ok) {
          if (!cancelled) {
            setManifest({
              loaded: true,
              error: `HTTP ${res.status}`,
              primary: null,
              peerMode: null,
              allowedPeers: [],
              routerUrl: null,
            });
          }
          return;
        }
        const data = (await res.json()) as {
          theme?: { primary?: string };
          peer_policy?: { mode?: string };
          allowed_peers?: unknown;
          llm_router?: { base_url?: string };
        };
        const allowed = Array.isArray(data.allowed_peers)
          ? data.allowed_peers.filter((v): v is string => typeof v === 'string')
          : [];
        if (!cancelled) {
          setManifest({
            loaded: true,
            error: null,
            primary: data.theme?.primary ?? null,
            peerMode: data.peer_policy?.mode ?? null,
            allowedPeers: allowed,
            routerUrl: data.llm_router?.base_url ?? null,
          });
        }
      } catch {
        if (!cancelled) {
          setManifest({
            loaded: true,
            error: 'Fetch blocked or unavailable',
            primary: null,
            peerMode: null,
            allowedPeers: [],
            routerUrl: null,
          });
        }
      }
    };

    runDomChecks();
    if (expanded) {
      void runManifestCheck();
    }
    return () => {
      cancelled = true;
    };
  }, [expanded, traceCount]);

  const checklist = useMemo(
    () => [
      {
        id: 'stock',
        title: 'Low-stock trigger detected',
        done: lowStockCount > 0,
        detail: `${lowStockCount} of ${skuCount} SKU(s) below reorder threshold.`,
      },
      {
        id: 'rfq',
        title: 'Cross-origin supplier replies',
        done: supplierReplyCount >= 2,
        detail: `${supplierReplyCount}/2 independent origins quoted (consent card gated).`,
      },
      {
        id: 'checksum',
        title: 'Integer-paise checksum guard',
        done: quoteCount > 0 && checksumError === null,
        detail: checksumError ?? `${completeQuoteCount} complete, ${partialQuoteCount} partial quote(s) checked.`,
      },
      {
        id: 'rank',
        title: 'Deterministic winner ranked',
        done: hasWinner,
        detail: hasWinner && winnerSummary ? `${rankMode}: ${winnerSummary}` : 'Awaiting recorded quotes.',
      },
      {
        id: 'po',
        title: 'Local SHA-256 PO receipt',
        done: poCount > 0,
        detail: latestPoId ? `${latestPoId} stored (v${stateVersion}).` : 'Browser asks approval before committing PO.',
      },
    ],
    [
      lowStockCount,
      skuCount,
      supplierReplyCount,
      quoteCount,
      checksumError,
      completeQuoteCount,
      partialQuoteCount,
      hasWinner,
      winnerSummary,
      rankMode,
      poCount,
      latestPoId,
      stateVersion,
    ],
  );

  const completedCount = checklist.filter((c) => c.done).length;
  const activeScenario = SCENARIOS[scenarioId];
  const manifestHexMatches =
    manifest.primary !== null &&
    manifest.primary.toLowerCase() === expectedThemeHex.toLowerCase();

  const handleResetConfirm = () => {
    onResetDemo();
    setConfirmReset(false);
  };

  const handleSelectScenario = (id: ScenarioId) => {
    setScenarioId(id);
    onSetRankMode(SCENARIOS[id].targetMode);
  };

  return (
    <section id="judge-mode" className="judge-shell d2d-card" aria-label="Judge Mode and Trust Inspector">
      <div className="judge-bar">
        <div className="judge-bar-left">
          <span className="d2d-icon-badge d2d-icon-badge-sm">
            <Icon name="shield" size={15} />
          </span>
          <div>
            <div className="judge-bar-title">
              Judge Mode &amp; Trust Inspector
              <span className={`d2d-badge tabular ${completedCount === checklist.length ? 'd2d-badge-ok' : 'd2d-badge-brand'}`}>
                {completedCount}/{checklist.length} verified
              </span>
            </div>
            <p className="judge-bar-sub">
              Live protocol checklist, walkthrough prompts, demo reset, and browser-side security verification.
            </p>
          </div>
        </div>

        <div className="judge-bar-actions">
          {!confirmReset ? (
            <button
              type="button"
              className="d2d-btn d2d-btn-ghost"
              style={{ minHeight: 36, padding: '0 12px' }}
              onClick={() => setConfirmReset(true)}
            >
              <Icon name="refresh" size={14} /> Reset Demo
            </button>
          ) : (
            <div className="judge-confirm-group">
              <button
                type="button"
                className="d2d-btn d2d-btn-danger"
                style={{ minHeight: 36, padding: '0 12px' }}
                onClick={handleResetConfirm}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                className="d2d-btn d2d-btn-ghost"
                style={{ minHeight: 36, padding: '0 12px' }}
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            className="d2d-btn d2d-btn-secondary"
            style={{ minHeight: 36, padding: '0 14px' }}
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            <Icon name="terminal" size={14} />
            {expanded ? 'Hide Inspector' : 'Open Judge Mode'}
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="judge-body">
          <div className="judge-grid">
            <div className="judge-col">
              <div className="judge-col-head">
                <h3 className="judge-col-title">Guided Walkthrough</h3>
                <div className="judge-seg">
                  <button
                    type="button"
                    className={`judge-seg-btn ${scenarioId === 'balanced_vs_urgent' ? 'is-active' : ''}`}
                    onClick={() => handleSelectScenario('balanced_vs_urgent')}
                  >
                    Oil + Rice
                  </button>
                  <button
                    type="button"
                    className={`judge-seg-btn ${scenarioId === 'cement_shortfall' ? 'is-active' : ''}`}
                    onClick={() => handleSelectScenario('cement_shortfall')}
                  >
                    Cement Shortfall
                  </button>
                </div>
              </div>

              <p className="judge-note">
                <strong>{activeScenario.title}:</strong> {activeScenario.subtitle}
              </p>

              <div className="judge-step-list">
                {activeScenario.steps.map((step) => (
                  <button
                    key={step.label}
                    type="button"
                    className="judge-prompt-btn"
                    onClick={() => onLoadPrompt(step.prompt)}
                  >
                    <span className="judge-prompt-label">
                      <Icon name="bolt" size={13} />
                      {step.label}
                    </span>
                    <span className="judge-prompt-text">{step.prompt}</span>
                  </button>
                ))}
              </div>

              <div className="judge-checklist">
                {checklist.map((item) => (
                  <div key={item.id} className={`judge-check-row ${item.done ? 'is-done' : ''}`}>
                    <span className={`d2d-badge ${item.done ? 'd2d-badge-ok' : 'd2d-badge-neutral'}`}>
                      <Icon name={item.done ? 'check' : 'clock'} size={12} />
                      {item.done ? 'PASS' : 'WAIT'}
                    </span>
                    <div>
                      <div className="judge-check-title">{item.title}</div>
                      <div className="judge-check-detail">{item.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="judge-col">
              <div className="judge-col-head">
                <h3 className="judge-col-title">MVP Profile 0.3 Trust Checks</h3>
                <a className="d2d-badge d2d-badge-neutral" href="/agent-manifest.json" target="_blank" rel="noreferrer">
                  manifest <Icon name="externalLink" size={11} />
                </a>
              </div>

              <div className="judge-trust-grid">
                <div className="judge-trust-tile">
                  <div className="judge-trust-top">
                    <span className="judge-trust-label">External Scripts / CSS</span>
                    <span className={`d2d-badge tabular ${domAudit.externalScripts === 0 && domAudit.externalStyles === 0 ? 'd2d-badge-ok' : 'd2d-badge-danger'}`}>
                      {domAudit.externalScripts} JS &middot; {domAudit.externalStyles} CSS
                    </span>
                  </div>
                  <p className="judge-check-detail">Self-hosted bundle and fonts only; zero CDN execution.</p>
                </div>

                <div className="judge-trust-tile">
                  <div className="judge-trust-top">
                    <span className="judge-trust-label">URL Key Leak Check</span>
                    <span className={`d2d-badge ${!domAudit.urlHasKeyPattern ? 'd2d-badge-ok' : 'd2d-badge-danger'}`}>
                      {!domAudit.urlHasKeyPattern ? 'CLEAN' : 'KEY IN URL'}
                    </span>
                  </div>
                  <p className="judge-check-detail">No API key patterns present in query string or hash.</p>
                </div>

                <div className="judge-trust-tile">
                  <div className="judge-trust-top">
                    <span className="judge-trust-label">Manifest Theme Sync</span>
                    <span className={`d2d-badge mono ${manifestHexMatches ? 'd2d-badge-ok' : 'd2d-badge-warn'}`}>
                      {manifest.primary ?? (manifest.error ?? 'Loading')}
                    </span>
                  </div>
                  <p className="judge-check-detail">
                    Expected <code className="mono">{expectedThemeHex}</code> for embedded <code className="mono">#agent-app</code> accent parity.
                  </p>
                </div>

                <div className="judge-trust-tile">
                  <div className="judge-trust-top">
                    <span className="judge-trust-label">Peer Allowlist Policy</span>
                    <span className="d2d-badge d2d-badge-brand">
                      <Icon name="lock" size={11} />
                      {manifest.peerMode ?? 'pending'}
                    </span>
                  </div>
                  <p className="judge-check-detail mono" style={{ overflowWrap: 'anywhere' }}>
                    {manifest.allowedPeers.length > 0
                      ? manifest.allowedPeers.join(', ')
                      : manifest.loaded
                        ? 'None listed'
                        : 'Reading /agent-manifest.json...'}
                  </p>
                </div>
              </div>

              <div className="judge-storage-box">
                <div className="judge-trust-top">
                  <span className="judge-trust-label">Browser-Local Key Slots (Names Only)</span>
                  <span className="d2d-badge d2d-badge-neutral tabular">
                    {domAudit.storageReadable ? `${domAudit.keySlotNames.length} slot(s)` : 'Restricted'}
                  </span>
                </div>
                <p className="judge-check-detail">
                  {domAudit.keySlotNames.length > 0
                    ? domAudit.keySlotNames.join(', ')
                    : 'No agent/key slot names detected in this origin storage.'}
                </p>
                <p className="judge-disclaimer">
                  Secret values are never read into UI, URLs, or partner RFQs. Partner calls carry only the visitor-approved text (under 140 chars). SHA-256 PO receipts verify local payload integrity and are not cryptographic signatures.
                </p>
                {manifest.routerUrl ? (
                  <p className="judge-check-detail mono">Default router: {manifest.routerUrl}</p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}