import { useEffect, useState } from 'react';

interface NetworkMeshSvgProps {
  readonly retailerHost: string;
  readonly alphaHost: string;
  readonly betaHost: string;
  readonly stateVersion: number;
  readonly quotesCount: number;
}

export function NetworkMeshSvg({
  retailerHost,
  alphaHost,
  betaHost,
  stateVersion,
  quotesCount,
}: NetworkMeshSvgProps) {
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [probeState, setProbeState] = useState<'probing' | 'live' | 'fallback'>('probing');
  const [hovered, setHovered] = useState<'hub' | 'alpha' | 'beta' | null>(null);

  useEffect(() => {
    let active = true;
    const t0 = performance.now();
    fetch('/agent-manifest.json', { cache: 'no-store' })
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setLatencyMs(Math.max(1, Math.round(performance.now() - t0)));
          setProbeState('live');
        } else {
          setProbeState('fallback');
        }
      })
      .catch(() => {
        if (active) setProbeState('fallback');
      });
    return () => {
      active = false;
    };
  }, [stateVersion]);

  const strokeHub = hovered === 'alpha' ? '#10b981' : hovered === 'beta' ? '#f59e0b' : '#3b82f6';
  const alphaPath = 'M 180 4 C 180 34, 88 26, 88 60';
  const betaPath = 'M 180 4 C 180 34, 272 26, 272 60';

  return (
    <div className="mesh-3d-inner">
      <div className="mesh-layer-grid" aria-hidden="true" />

      <div className="mesh-header-row">
        <span className="mesh-kicker">Live Origin Mesh Topology</span>
        <span className="mesh-status-dot mesh-status-blue tabular">
          <span className="mesh-dot-live mesh-dot-blue" />
          {probeState === 'live' && latencyMs !== null ? `LOCAL ${latencyMs} ms` : probeState === 'probing' ? 'PROBING...' : 'STANDBY'}
        </span>
      </div>

      <div
        className={`mesh-node mesh-node-hub ${hovered === 'hub' ? 'is-focused' : ''}`}
        onMouseEnter={() => setHovered('hub')}
        onMouseLeave={() => setHovered(null)}
      >
        <div className="mesh-node-top">
          <span className="mesh-kicker">Origin 1 &middot; Buyer Hub</span>
          <span className="mesh-status-dot mesh-status-blue">
            <span className="mesh-dot-live mesh-dot-blue" />
            v{stateVersion}
          </span>
        </div>
        <strong className="mesh-title">Kirana Retailer Hub</strong>
        <code className="mesh-host tabular">{retailerHost}</code>
      </div>

      <svg className="mesh-bezier-connector" viewBox="0 0 360 64" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="d2dRailAlpha" x1="50%" y1="0%" x2="22%" y2="100%">
            <stop offset="0%" stopColor={strokeHub} stopOpacity="0.95" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="d2dRailBeta" x1="50%" y1="0%" x2="78%" y2="100%">
            <stop offset="0%" stopColor={strokeHub} stopOpacity="0.95" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.95" />
          </linearGradient>
          <filter id="d2dPulseGlow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path d={alphaPath} fill="none" stroke="rgba(16,185,129,0.22)" strokeWidth="4" />
        <path d={betaPath} fill="none" stroke="rgba(245,158,11,0.22)" strokeWidth="4" />
        <path className="mesh-pulse" d={alphaPath} fill="none" stroke="url(#d2dRailAlpha)" strokeWidth="2" strokeDasharray="5 5" />
        <path className="mesh-pulse mesh-pulse-delay" d={betaPath} fill="none" stroke="url(#d2dRailBeta)" strokeWidth="2" strokeDasharray="5 5" />
        <circle r="3.4" fill="#34d399" filter="url(#d2dPulseGlow)">
          <animateMotion dur="2.4s" repeatCount="indefinite" path={alphaPath} />
        </circle>
        <circle r="3.4" fill="#fbbf24" filter="url(#d2dPulseGlow)">
          <animateMotion dur="2.4s" begin="0.8s" repeatCount="indefinite" path={betaPath} />
        </circle>
        <circle cx="180" cy="4" r="3.5" fill="#60a5fa" />
        <circle cx="88" cy="60" r="3.5" fill="#10b981" />
        <circle cx="272" cy="60" r="3.5" fill="#f59e0b" />
      </svg>

      <div className="mesh-subrow">
        <div
          className={`mesh-node mesh-node-alpha ${hovered === 'alpha' ? 'is-focused' : ''}`}
          onMouseEnter={() => setHovered('alpha')}
          onMouseLeave={() => setHovered(null)}
        >
          <div className="mesh-node-top">
            <span className="mesh-kicker">Origin 2 &middot; Alpha</span>
            <span className="mesh-status-dot">
              <span className="mesh-dot-live" />
              BRIDGE
            </span>
          </div>
          <strong className="mesh-title" title="Metro Wholesale Distributors">Metro Wholesale Distributors</strong>
          <code className="mesh-host tabular">{alphaHost}</code>
        </div>

        <div
          className={`mesh-node mesh-node-beta ${hovered === 'beta' ? 'is-focused' : ''}`}
          onMouseEnter={() => setHovered('beta')}
          onMouseLeave={() => setHovered(null)}
        >
          <div className="mesh-node-top">
            <span className="mesh-kicker">Origin 3 &middot; Beta</span>
            <span className="mesh-status-dot mesh-status-amber">
              <span className="mesh-dot-live mesh-dot-amber" />
              BRIDGE
            </span>
          </div>
          <strong className="mesh-title" title="QuickSupply Distributors">QuickSupply Distributors</strong>
          <code className="mesh-host tabular">{betaHost}</code>
        </div>
      </div>

      <div className="mesh-caption tabular">
        {hovered === 'alpha'
          ? `Peer Alpha (${alphaHost}) \u00B7 Consent-gated RFQ & quote verification`
          : hovered === 'beta'
            ? `Peer Beta (${betaHost}) \u00B7 Consent-gated RFQ & quote verification`
            : `Consent-gated bridge reads \u00B7 ${quotesCount} quote(s) recorded`}
      </div>
    </div>
  );
}