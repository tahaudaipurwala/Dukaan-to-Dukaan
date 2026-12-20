export type {
  AvailabilityStatus,
  BulkDiscountTier,
  CounterOfferRequest,
  CounterOfferResult,
  CounterOfferStatus,
  CurrencyCode,
  OrderReceipt,
  OrderReceiptLine,
  ProductCategory,
  QuoteLineStatus,
  QuoteRequest,
  QuoteRequestLine,
  ReorderCandidate,
  ReservationFailureCode,
  ReservationRequest,
  ReservationResult,
  RetailInventoryItem,
  RetailInventoryUpdateResult,
  SupplierProfile,
  SupplierProfileId,
  SupplierQuote,
  SupplierQuoteLine,
  SupplierSku,
  SupplierState,
} from './types.js';

export {
  applyDiscountBpsPaise,
  bpsToPercent,
  ceilUnitPricePaiseForMargin,
  formatINR,
  fromPaise,
  percentToBps,
  roundMoney,
  toPaise,
} from './money.js';

export {
  applyConfirmedReceiptToRetailInventory,
  calculateReorderQuantity,
  detectLowStockItems,
  isLowStock,
  simulateCustomerSale,
  simulateRushHour,
} from './inventory.js';
export type { RushHourResult, SaleSimulationResult } from './inventory.js';

export { buildSupplierQuote, resolveEligibleDiscountPercent } from './pricing.js';
export type { BuildQuoteOptions } from './pricing.js';

export {
  evaluateCounterOffer,
  MAX_COUNTER_EXTRA_DISCOUNT_PERCENT,
  MIN_COUNTER_EXTRA_DISCOUNT_PERCENT,
  MIN_FEASIBLE_COUNTER_OFFER_PERCENT,
} from './negotiation.js';

export {
  canonicalizeJson,
  computeSha256Hex,
  findReceiptByIdempotencyKey,
  reserveOrder,
  verifyReceiptDigest,
} from './reservation.js';
export type { ReserveOrderOutcome } from './reservation.js';
