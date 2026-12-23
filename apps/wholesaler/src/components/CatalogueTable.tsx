import { useMemo, useState } from 'react';
import { formatINR } from '@dukaan/commerce-domain';
import type { BulkDiscountTier, ProductCategory, SupplierSku } from '@dukaan/commerce-domain';
import { filterCatalogue, getSkuStockStatus } from '../catalogue/index.js';
import { computeTierPreviewUnitPrice } from '../pricing/index.js';
import { Icon } from './Icons.js';
import { SmoothHorizontalTrack } from './SmoothHorizontalTrack.js';
import { TierChartSvg } from './TierChartSvg.js';

interface CatalogueTableProps {
  readonly catalogue: readonly SupplierSku[];
  readonly discountTiers: readonly BulkDiscountTier[];
}

const CATEGORIES: readonly ('ALL' | ProductCategory)[] = ['ALL', 'FMCG', 'Hardware', 'Electrical'];

export function CatalogueTable({ catalogue, discountTiers }: CatalogueTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ProductCategory>('ALL');
  const [previewQty, setPreviewQty] = useState(30);

  const filtered = useMemo(
    () => filterCatalogue(catalogue, searchQuery, categoryFilter),
    [catalogue, searchQuery, categoryFilter],
  );

  const previewSku = filtered[0] ?? catalogue[0];
  const previewResult = previewSku
    ? computeTierPreviewUnitPrice(previewSku, discountTiers, previewQty)
    : null;

  const trackSlides = useMemo(
    () =>
      catalogue.slice(0, 8).map((sku) => {
        const status = getSkuStockStatus(sku.availableQuantity);
        return (
          <div key={sku.productId} className="ws-sku-card">
            <div className="ws-kpi-head">
              <span className="ws-code-chip">{sku.productId}</span>
              <span
                className={`d2d-badge ${
                  status === 'in_stock'
                    ? 'd2d-badge-ok'
                    : status === 'low'
                      ? 'd2d-badge-warn'
                      : 'd2d-badge-danger'
                }`}
              >
                {status === 'in_stock' ? 'In Stock' : status === 'low' ? 'Low' : 'Empty'}
              </span>
            </div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '0.96rem', color: 'var(--ink-heading)' }}>
              {sku.name}
            </strong>
            <div className="ws-sku-card-price tabular">{formatINR(sku.baseWholesalePrice)}</div>
            <div className="ws-kpi-foot tabular">
              {sku.availableQuantity} {sku.unit}(s) on hand &middot; Min margin {(sku.minMarginRate * 100).toFixed(0)}%
            </div>
          </div>
        );
      }),
    [catalogue],
  );

  return (
    <section id="catalogue" aria-labelledby="catalogue-heading">
      <div className="ws-section-head">
        <div>
          <span className="ws-section-kicker">Authoritative State Model</span>
          <h2 id="catalogue-heading" className="ws-section-title">Wholesale Catalogue</h2>
          <p className="ws-section-desc">
            Drag the featured SKU deck or filter the table below. Prices, margins, and stock read straight from live supplier state.
          </p>
        </div>
      </div>

      <div style={{ marginBottom: 24 }}>
        <SmoothHorizontalTrack label="Featured supplier SKUs" items={trackSlides} />
      </div>

      <div className="ws-catalogue-bento">
        <article className="d2d-card">
          <div className="ws-filter-bar">
            <div className="ws-search-wrap">
              <span className="ws-search-icon">
                <Icon name="search" size={15} />
              </span>
              <input
                type="search"
                className="ws-input ws-input-search"
                placeholder="Search SKU ID, product name, or category..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search supplier catalogue"
              />
            </div>
            <div className="ws-segmented">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`ws-seg-btn ${categoryFilter === cat ? 'ws-seg-btn-active' : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU ID</th>
                  <th>Category</th>
                  <th>Unit</th>
                  <th className="ws-num">Base Price</th>
                  <th className="ws-num">Min Margin</th>
                  <th className="ws-num">On Hand</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 24 }}>
                      No SKUs match the active search or category filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((sku) => {
                    const status = getSkuStockStatus(sku.availableQuantity);
                    return (
                      <tr key={sku.productId}>
                        <td style={{ fontWeight: 600, color: 'var(--ink-heading)' }}>{sku.name}</td>
                        <td><code className="ws-code-chip">{sku.productId}</code></td>
                        <td>{sku.category}</td>
                        <td>{sku.unit}</td>
                        <td className="ws-num">{formatINR(sku.baseWholesalePrice)}</td>
                        <td className="ws-num">{(sku.minMarginRate * 100).toFixed(0)}%</td>
                        <td className="ws-num" style={{ fontWeight: 700 }}>{sku.availableQuantity}</td>
                        <td>
                          {status === 'in_stock' ? (
                            <span className="d2d-badge d2d-badge-ok">In Stock</span>
                          ) : status === 'low' ? (
                            <span className="d2d-badge d2d-badge-warn">Low Stock</span>
                          ) : (
                            <span className="d2d-badge d2d-badge-danger">Out of Stock</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>

        <aside className="d2d-card">
          <div className="ws-kpi-head" style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: '1.08rem' }}>Bulk & Tiered Pricing</h3>
            <span className="d2d-icon-badge d2d-icon-badge-sm">
              <Icon name="sliders" size={15} />
            </span>
          </div>

          <TierChartSvg tiers={discountTiers} />

          {previewSku && previewResult ? (
            <div className="ws-preview-box">
              <span className="ws-meta-label">Live Tier Calculator</span>
              <strong style={{ fontSize: '0.88rem', color: 'var(--ink-heading)' }}>{previewSku.name}</strong>
              <label className="ws-field">
                <span className="ws-field-label tabular">Order Quantity: {previewQty} {previewSku.unit}(s)</span>
                <input
                  type="range"
                  min={1}
                  max={80}
                  value={previewQty}
                  onChange={(e) => setPreviewQty(Number(e.target.value))}
                  style={{ accentColor: 'var(--brand)' }}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
                <span style={{ color: 'var(--ink-muted)' }}>Applied tier</span>
                <strong className="tabular">{previewResult.discountPercent}% off</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.94rem' }}>
                <span style={{ color: 'var(--ink-muted)' }}>Unit price</span>
                <strong className="tabular" style={{ color: 'var(--brand)' }}>
                  {formatINR(previewResult.discountedUnitPrice)}
                </strong>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </section>
  );
}