import {
  applyDiscountBpsPaise,
  bpsToPercent,
  ceilUnitPricePaiseForMargin,
  fromPaise,
  percentToBps,
  toPaise,
} from './money.js';
import type {
  CounterOfferRequest,
  CounterOfferResult,
  SupplierProfile,
  SupplierQuote,
  SupplierQuoteLine,
} from './types.js';

export const MIN_COUNTER_EXTRA_DISCOUNT_PERCENT = 1;
export const MAX_COUNTER_EXTRA_DISCOUNT_PERCENT = 5;
export const MIN_FEASIBLE_COUNTER_OFFER_PERCENT = 0.5;

function computeLineHeadroomBps(
  listUnitPaise: number,
  unitCostPaise: number,
  minMarginRate: number,
  baseTierBps: number,
): number {
  if (listUnitPaise <= 0) {
    return 0;
  }
  const minUnitPaise = ceilUnitPricePaiseForMargin(unitCostPaise, minMarginRate);
  if (minUnitPaise >= listUnitPaise) {
    return 0;
  }
  let maxTotalBps = Math.floor(((listUnitPaise - minUnitPaise) * 10000) / listUnitPaise);
  if (maxTotalBps > 10000) {
    maxTotalBps = 10000;
  }
  while (maxTotalBps > 0 && applyDiscountBpsPaise(listUnitPaise, maxTotalBps) < minUnitPaise) {
    maxTotalBps -= 1;
  }
  return Math.max(0, maxTotalBps - baseTierBps);
}

function applyExtraDiscountToQuote(
  quote: SupplierQuote,
  extraDiscountBps: number,
  status: 'accepted' | 'countered',
  reason: string,
): SupplierQuote {
  let listSubtotalPaise = 0;
  let finalTotalPaise = 0;

  const updatedLines: SupplierQuoteLine[] = quote.lines.map((line) => {
    if (line.fulfillableQuantity <= 0) {
      return line;
    }
    const listUnitPaise = toPaise(line.listUnitPrice);
    const totalBps = Math.min(10000, percentToBps(line.discountPercent) + extraDiscountBps);
    const discountedUnitPaise = applyDiscountBpsPaise(listUnitPaise, totalBps);

    const lineListPaise = listUnitPaise * line.fulfillableQuantity;
    const lineFinalPaise = discountedUnitPaise * line.fulfillableQuantity;

    listSubtotalPaise += lineListPaise;
    finalTotalPaise += lineFinalPaise;

    return {
      ...line,
      discountPercent: bpsToPercent(totalBps),
      discountedUnitPrice: fromPaise(discountedUnitPaise),
      lineListSubtotal: fromPaise(lineListPaise),
      lineDiscountAmount: fromPaise(lineListPaise - lineFinalPaise),
      lineSubtotal: fromPaise(lineFinalPaise),
    };
  });

  return {
    ...quote,
    lines: updatedLines,
    listSubtotal: fromPaise(listSubtotalPaise),
    discountAmount: fromPaise(listSubtotalPaise - finalTotalPaise),
    finalTotal: fromPaise(finalTotalPaise),
    counterOfferStatus: status,
    counterOfferAppliedExtraDiscountPercent: bpsToPercent(extraDiscountBps),
    supplierNote: reason,
  };
}

export function evaluateCounterOffer(
  supplier: SupplierProfile,
  quote: SupplierQuote,
  request: CounterOfferRequest,
  nowIso: string,
): CounterOfferResult {
  const reject = (reason: string): CounterOfferResult => ({
    status: 'rejected',
    requestedExtraDiscountPercent: request.extraDiscountPercent,
    appliedExtraDiscountPercent: 0,
    reason,
    updatedQuote: {
      ...quote,
      counterOfferStatus: quote.counterOfferStatus === 'none' ? 'rejected' : quote.counterOfferStatus,
      supplierNote: reason,
    },
  });

  if (quote.supplierId !== supplier.supplierId) {
    return reject('Counter-offer supplier does not match quotation issuer.');
  }
  if (quote.quoteId !== request.quoteId) {
    return reject('Counter-offer quoteId does not match the target quotation.');
  }
  if (quote.counterOfferStatus !== 'none') {
    return reject('Maximum of one counter-offer round per quotation already used.');
  }
  if (Date.parse(nowIso) > Date.parse(quote.expiresAt)) {
    return reject('Quotation has expired and can no longer be negotiated.');
  }
  if (quote.availabilityStatus !== 'complete') {
    return reject('Counter-offers apply only to complete-fulfilment quotations.');
  }
  if (
    !Number.isFinite(request.extraDiscountPercent) ||
    request.extraDiscountPercent < MIN_COUNTER_EXTRA_DISCOUNT_PERCENT ||
    request.extraDiscountPercent > MAX_COUNTER_EXTRA_DISCOUNT_PERCENT
  ) {
    return reject(
      `Requested extra discount must be between ${MIN_COUNTER_EXTRA_DISCOUNT_PERCENT}% and ${MAX_COUNTER_EXTRA_DISCOUNT_PERCENT}%.`,
    );
  }

  const skuById = new Map(supplier.catalogue.map((sku) => [sku.productId, sku]));
  let minHeadroomBps = Number.POSITIVE_INFINITY;

  for (const line of quote.lines) {
    const sku = skuById.get(line.productId);
    if (!sku) {
      return reject(`SKU ${line.productId} is no longer in supplier catalogue.`);
    }
    const headroom = computeLineHeadroomBps(
      toPaise(line.listUnitPrice),
      toPaise(sku.unitCost),
      sku.minMarginRate,
      percentToBps(line.discountPercent),
    );
    if (headroom < minHeadroomBps) {
      minHeadroomBps = headroom;
    }
  }

  if (!Number.isFinite(minHeadroomBps)) {
    return reject('Quotation has no eligible lines for negotiation.');
  }

  const requestedBps = percentToBps(request.extraDiscountPercent);
  const minFeasibleBps = percentToBps(MIN_FEASIBLE_COUNTER_OFFER_PERCENT);

  if (requestedBps <= minHeadroomBps) {
    const appliedPct = bpsToPercent(requestedBps);
    const reason = `Accepted full ${appliedPct}% additional discount within gross margin floors.`;
    return {
      status: 'accepted',
      requestedExtraDiscountPercent: request.extraDiscountPercent,
      appliedExtraDiscountPercent: appliedPct,
      reason,
      updatedQuote: applyExtraDiscountToQuote(quote, requestedBps, 'accepted', reason),
    };
  }

  if (minHeadroomBps >= minFeasibleBps) {
    const appliedPct = bpsToPercent(minHeadroomBps);
    const reason = `Requested ${request.extraDiscountPercent}% breaches margin floor; countered with ${appliedPct}% additional discount.`;
    return {
      status: 'countered',
      requestedExtraDiscountPercent: request.extraDiscountPercent,
      appliedExtraDiscountPercent: appliedPct,
      reason,
      updatedQuote: applyExtraDiscountToQuote(quote, minHeadroomBps, 'countered', reason),
    };
  }

  return reject(
    `Margin floor leaves only ${bpsToPercent(minHeadroomBps)}% headroom (below ${MIN_FEASIBLE_COUNTER_OFFER_PERCENT}% minimum).`,
  );
}
