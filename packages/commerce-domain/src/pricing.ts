import { applyDiscountBpsPaise, bpsToPercent, fromPaise, percentToBps, toPaise } from './money.js';
import type {
  AvailabilityStatus,
  BulkDiscountTier,
  QuoteRequest,
  SupplierProfile,
  SupplierQuote,
  SupplierQuoteLine,
} from './types.js';

export function resolveEligibleDiscountPercent(
  tiers: readonly BulkDiscountTier[],
  quantity: number,
): number {
  if (quantity <= 0) {
    return 0;
  }
  const sortedDescending = [...tiers].sort((a, b) => b.minQuantity - a.minQuantity);
  for (const tier of sortedDescending) {
    const meetsMin = quantity >= tier.minQuantity;
    const meetsMax = tier.maxQuantity === null || quantity <= tier.maxQuantity;
    if (meetsMin && meetsMax) {
      return tier.discountPercent;
    }
  }
  return 0;
}

export interface BuildQuoteOptions {
  readonly quoteId: string;
  readonly nowIso: string;
  readonly ttlMinutes?: number;
}

function addHoursIso(baseIso: string, hours: number): string {
  const baseMs = Date.parse(baseIso);
  if (Number.isNaN(baseMs)) {
    throw new RangeError(`Invalid ISO timestamp: ${baseIso}`);
  }
  return new Date(baseMs + hours * 60 * 60 * 1000).toISOString();
}

function addMinutesIso(baseIso: string, minutes: number): string {
  const baseMs = Date.parse(baseIso);
  if (Number.isNaN(baseMs)) {
    throw new RangeError(`Invalid ISO timestamp: ${baseIso}`);
  }
  return new Date(baseMs + minutes * 60 * 1000).toISOString();
}

export function buildSupplierQuote(
  supplier: SupplierProfile,
  request: QuoteRequest,
  options: BuildQuoteOptions,
): SupplierQuote {
  const ttlMinutes = options.ttlMinutes ?? 30;
  if (ttlMinutes <= 0) {
    throw new RangeError(`ttlMinutes must be positive, received: ${String(ttlMinutes)}`);
  }
  if (request.lines.length === 0) {
    throw new RangeError('Quote request must contain at least one line item.');
  }

  const skuById = new Map(supplier.catalogue.map((sku) => [sku.productId, sku]));

  const lines: SupplierQuoteLine[] = [];
  let listSubtotalPaise = 0;
  let finalTotalPaise = 0;

  for (const reqLine of request.lines) {
    if (!Number.isInteger(reqLine.quantity) || reqLine.quantity <= 0) {
      throw new RangeError(
        `Requested quantity for ${reqLine.productId} must be a positive integer.`,
      );
    }

    const sku = skuById.get(reqLine.productId);
    if (!sku) {
      lines.push({
        productId: reqLine.productId,
        productName: reqLine.productId,
        unit: 'unit',
        requestedQuantity: reqLine.quantity,
        availableQuantity: 0,
        fulfillableQuantity: 0,
        listUnitPrice: 0,
        discountPercent: 0,
        discountedUnitPrice: 0,
        lineListSubtotal: 0,
        lineDiscountAmount: 0,
        lineSubtotal: 0,
        status: 'not_carried',
      });
      continue;
    }

    const fulfillableQuantity = Math.min(reqLine.quantity, sku.availableQuantity);
    const status =
      sku.availableQuantity >= reqLine.quantity ? 'available' : 'insufficient';

    const listUnitPaise = toPaise(sku.baseWholesalePrice);
    const discountPercent =
      fulfillableQuantity > 0
        ? resolveEligibleDiscountPercent(supplier.discountTiers, fulfillableQuantity)
        : 0;
    const discountBps = percentToBps(discountPercent);
    const discountedUnitPaise =
      fulfillableQuantity > 0 ? applyDiscountBpsPaise(listUnitPaise, discountBps) : listUnitPaise;

    const lineListPaise = listUnitPaise * fulfillableQuantity;
    const lineFinalPaise = discountedUnitPaise * fulfillableQuantity;
    const lineDiscountPaise = lineListPaise - lineFinalPaise;

    listSubtotalPaise += lineListPaise;
    finalTotalPaise += lineFinalPaise;

    lines.push({
      productId: sku.productId,
      productName: sku.name,
      unit: sku.unit,
      requestedQuantity: reqLine.quantity,
      availableQuantity: sku.availableQuantity,
      fulfillableQuantity,
      listUnitPrice: fromPaise(listUnitPaise),
      discountPercent: bpsToPercent(discountBps),
      discountedUnitPrice: fromPaise(discountedUnitPaise),
      lineListSubtotal: fromPaise(lineListPaise),
      lineDiscountAmount: fromPaise(lineDiscountPaise),
      lineSubtotal: fromPaise(lineFinalPaise),
      status,
    });
  }

  const allComplete = lines.every((line) => line.status === 'available');
  const anyFulfillable = lines.some((line) => line.fulfillableQuantity > 0);
  const availabilityStatus: AvailabilityStatus = allComplete
    ? 'complete'
    : anyFulfillable
      ? 'partial'
      : 'unavailable';

  const discountAmountPaise = listSubtotalPaise - finalTotalPaise;
  const note =
    availabilityStatus === 'complete'
      ? `All ${lines.length} requested SKU(s) available in full.`
      : availabilityStatus === 'partial'
        ? 'Insufficient stock on one or more lines; totals reflect fulfillable quantities only.'
        : 'None of the requested items can currently be fulfilled.';

  return {
    quoteId: options.quoteId,
    supplierId: supplier.supplierId,
    supplierName: supplier.businessName,
    supplierOrigin: supplier.supplierOrigin,
    currency: 'INR',
    createdAt: options.nowIso,
    expiresAt: addMinutesIso(options.nowIso, ttlMinutes),
    deliveryStart: addHoursIso(options.nowIso, supplier.deliveryStartHours),
    deliveryEnd: addHoursIso(options.nowIso, supplier.deliveryEndHours),
    deliveryHours: supplier.deliveryHours,
    deliveryLabel: supplier.deliveryLabel,
    reliabilityScore: supplier.reliabilityScore,
    lines,
    listSubtotal: fromPaise(listSubtotalPaise),
    discountAmount: fromPaise(discountAmountPaise),
    finalTotal: fromPaise(finalTotalPaise),
    availabilityStatus,
    counterOfferStatus: 'none',
    counterOfferAppliedExtraDiscountPercent: 0,
    supplierNote: note,
  };
}
