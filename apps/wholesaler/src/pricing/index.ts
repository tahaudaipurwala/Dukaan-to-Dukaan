import {
  applyDiscountBpsPaise,
  fromPaise,
  percentToBps,
  resolveEligibleDiscountPercent,
  toPaise,
} from '@dukaan/commerce-domain';
import type { BulkDiscountTier, SupplierSku } from '@dukaan/commerce-domain';

export function formatTierRange(tier: BulkDiscountTier): string {
  if (tier.maxQuantity === null) {
    return `${tier.minQuantity}+`;
  }
  return `${tier.minQuantity}-${tier.maxQuantity}`;
}

export function computeTierPreviewUnitPrice(
  sku: SupplierSku,
  tiers: readonly BulkDiscountTier[],
  quantity: number,
): { readonly discountPercent: number; readonly discountedUnitPrice: number } {
  const discountPercent = resolveEligibleDiscountPercent(tiers, quantity);
  const discountedPaise = applyDiscountBpsPaise(
    toPaise(sku.baseWholesalePrice),
    percentToBps(discountPercent),
  );
  return {
    discountPercent,
    discountedUnitPrice: fromPaise(discountedPaise),
  };
}
