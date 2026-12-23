import { useState } from 'react';
import type { BulkDiscountTier } from '@dukaan/commerce-domain';

interface TierChartSvgProps {
  readonly tiers: readonly BulkDiscountTier[];
}

export function TierChartSvg({ tiers }: TierChartSvgProps) {
  const sorted = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
  const [hovered, setHovered] = useState<number | null>(null);
  const activeTier = hovered !== null ? sorted[hovered] : undefined;
  const maxDisc = Math.max(20, ...sorted.map((t) => t.discountPercent));
  const width = 380;
  const height = 186;
  const padL = 38;
  const padB = 30;
  const padT = 22;
  const plotW = width - padL - 16;
  const plotH = height - padB - padT;
  const stepW = sorted.length > 0 ? plotW / sorted.length : plotW;

  return (
    <div className="tier-chart-wrap">
      {activeTier ? (
        <div className="tier-tooltip">
          {activeTier.minQuantity}
          {activeTier.maxQuantity === null ? '+' : `\u2013${activeTier.maxQuantity}`} units &middot; {activeTier.discountPercent}% off
        </div>
      ) : null}
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Bulk and tiered pricing chart">
        {[0, 0.5, 1].map((f) => {
          const y = padT + plotH * (1 - f);
          const val = Math.round(maxDisc * f);
          return (
            <g key={f}>
              <line x1={padL} y1={y} x2={width - 16} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {val}%
              </text>
            </g>
          );
        })}
        {sorted.map((tier, idx) => {
          const barH = maxDisc > 0 ? (tier.discountPercent / maxDisc) * plotH : 0;
          const x = padL + idx * stepW + stepW * 0.16;
          const barW = Math.max(16, stepW * 0.68);
          const y = padT + plotH - barH;
          const label = tier.maxQuantity === null ? `${tier.minQuantity}+` : `${tier.minQuantity}-${tier.maxQuantity}`;
          const isActive = hovered === idx;
          return (
            <g
              key={tier.minQuantity}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={x}
                y={Math.min(y, padT + plotH - 6)}
                width={barW}
                height={Math.max(6, barH)}
                rx="7"
                fill={isActive ? 'var(--brand)' : 'var(--brand-soft)'}
                stroke={isActive ? 'var(--brand-2)' : 'var(--brand-border)'}
                strokeWidth="1.2"
              />
              <text
                x={x + barW / 2}
                y={Math.max(14, y - 6)}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={isActive ? '#f8fafc' : '#cbd5e1'}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {tier.discountPercent}%
              </text>
              <text
                x={x + barW / 2}
                y={height - 10}
                textAnchor="middle"
                fontSize="10.5"
                fill="#94a3b8"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="tier-chart-caption">
        {activeTier
          ? `Threshold ${activeTier.minQuantity}${activeTier.maxQuantity === null ? '+' : `\u2013${activeTier.maxQuantity}`} units applies ${activeTier.discountPercent}% off base wholesale price.`
          : 'Hover any bar to inspect quantity discount thresholds.'}
      </p>
    </div>
  );
}