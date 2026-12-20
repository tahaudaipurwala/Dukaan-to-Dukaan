import type { ProductCategory, SupplierSku } from '@dukaan/commerce-domain';
import type { WholesalerPersistedRecord } from '../types/wholesaler.js';

export type SkuStockStatus = 'in_stock' | 'low' | 'out_of_stock';

export const LOW_STOCK_VISUAL_THRESHOLD = 15;

export function getSkuStockStatus(availableQuantity: number): SkuStockStatus {
  if (availableQuantity <= 0) {
    return 'out_of_stock';
  }
  if (availableQuantity <= LOW_STOCK_VISUAL_THRESHOLD) {
    return 'low';
  }
  return 'in_stock';
}

export interface CatalogueSummary {
  readonly totalSkus: number;
  readonly totalUnitsOnHand: number;
  readonly lowStockSkus: number;
  readonly outOfStockSkus: number;
}

export function computeCatalogueSummary(state: WholesalerPersistedRecord): CatalogueSummary {
  let totalUnitsOnHand = 0;
  let lowStockSkus = 0;
  let outOfStockSkus = 0;

  for (const sku of state.catalogue) {
    totalUnitsOnHand += sku.availableQuantity;
    const status = getSkuStockStatus(sku.availableQuantity);
    if (status === 'out_of_stock') {
      outOfStockSkus += 1;
    } else if (status === 'low') {
      lowStockSkus += 1;
    }
  }

  return {
    totalSkus: state.catalogue.length,
    totalUnitsOnHand,
    lowStockSkus,
    outOfStockSkus,
  };
}

export function filterCatalogue(
  catalogue: readonly SupplierSku[],
  searchQuery: string,
  categoryFilter: 'ALL' | ProductCategory,
): readonly SupplierSku[] {
  const needle = searchQuery.trim().toLowerCase();
  return catalogue.filter((sku) => {
    if (categoryFilter !== 'ALL' && sku.category !== categoryFilter) {
      return false;
    }
    if (needle.length === 0) {
      return true;
    }
    return (
      sku.name.toLowerCase().includes(needle) ||
      sku.productId.toLowerCase().includes(needle) ||
      sku.category.toLowerCase().includes(needle)
    );
  });
}
