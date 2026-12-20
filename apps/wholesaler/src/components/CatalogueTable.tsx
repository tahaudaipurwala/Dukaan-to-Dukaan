import { useMemo, useState } from 'react';
import { formatINR } from '@dukaan/commerce-domain';
import type { BulkDiscountTier, ProductCategory, SupplierSku } from '@dukaan/commerce-domain';
import { filterCatalogue, getSkuStockStatus } from '../catalogue/index.js';
import { formatTierRange } from '../pricing/index.js';

interface CatalogueTableProps {
  readonly catalogue: readonly SupplierSku[];
  readonly discountTiers: readonly BulkDiscountTier[];
}

const CATEGORIES: readonly ('ALL' | ProductCategory)[] = ['ALL', 'FMCG', 'Hardware', 'Electrical'];

export function CatalogueTable({ catalogue, discountTiers }: CatalogueTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ProductCategory>('ALL');

  const filtered = useMemo(
    () => filterCatalogue(catalogue, searchQuery, categoryFilter),
    [catalogue, searchQuery, categoryFilter],
  );

  const sortedTiers = useMemo(
    () => [...discountTiers].sort((a, b) => a.minQuantity - b.minQuantity),
    [discountTiers],
  );

  return (
    <section className="panel" aria-labelledby="catalogue-heading">
      <div className="panel-header">
        <div>
          <h2 id="catalogue-heading">Wholesale Catalogue</h2>
          <p className="panel-subtitle">
            Live demo inventory (INR). Prices, discounts, and stock read directly from the supplier
            state model.
          </p>
        </div>

        <div className="tier-strip" aria-label="Bulk discount tiers">
          {sortedTiers.map((tier) => (
            <span key={tier.minQuantity} className="tier-pill tabular">
              {formatTierRange(tier)}: {tier.discountPercent}% off
            </span>
          ))}
        </div>
      </div>

      <div className="filter-bar">
        <input
          type="search"
          className="input"
          placeholder="Search SKU ID, product name, or category..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search supplier catalogue"
        />
        <div className="segmented">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`seg-btn ${categoryFilter === cat ? 'seg-btn-active' : ''}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU ID</th>
              <th>Category</th>
              <th>Unit</th>
              <th className="num">Base Price</th>
              <th className="num">Min Margin</th>
              <th className="num">Available Stock</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty-cell">
                  No SKUs match the current search or category filter.
                </td>
              </tr>
            ) : (
              filtered.map((sku) => {
                const status = getSkuStockStatus(sku.availableQuantity);
                return (
                  <tr key={sku.productId}>
                    <td className="cell-strong">{sku.name}</td>
                    <td>
                      <code className="inline-code">{sku.productId}</code>
                    </td>
                    <td>{sku.category}</td>
                    <td>{sku.unit}</td>
                    <td className="num tabular">{formatINR(sku.baseWholesalePrice)}</td>
                    <td className="num tabular">{(sku.minMarginRate * 100).toFixed(0)}%</td>
                    <td className="num tabular cell-strong">{sku.availableQuantity}</td>
                    <td>
                      {status === 'in_stock' ? (
                        <span className="badge badge-emerald">In Stock</span>
                      ) : status === 'low' ? (
                        <span className="badge badge-amber">Low Stock</span>
                      ) : (
                        <span className="badge badge-danger">Out of Stock</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
