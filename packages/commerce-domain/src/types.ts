export type CurrencyCode = 'INR';

export type ProductCategory = 'FMCG' | 'Hardware' | 'Electrical';

export interface RetailInventoryItem {
  readonly productId: string;
  readonly name: string;
  readonly category: ProductCategory;
  readonly unit: string;
  readonly currentQuantity: number;
  readonly reorderThreshold: number;
  readonly preferredReorderQuantity: number;
  readonly costPrice: number;
  readonly sellingPrice: number;
  readonly dailySalesVelocity: number;
  readonly lastUpdatedAt: string;
}

export interface ReorderCandidate {
  readonly productId: string;
  readonly name: string;
  readonly unit: string;
  readonly currentQuantity: number;
  readonly reorderThreshold: number;
  readonly preferredReorderQuantity: number;
  readonly recommendedQuantity: number;
}

export interface BulkDiscountTier {
  readonly minQuantity: number;
  readonly maxQuantity: number | null;
  readonly discountPercent: number;
}

export interface SupplierSku {
  readonly productId: string;
  readonly name: string;
  readonly category: ProductCategory;
  readonly unit: string;
  readonly baseWholesalePrice: number;
  readonly unitCost: number;
  readonly availableQuantity: number;
  /** Gross margin floor as a decimal in [0, 0.9), e.g. 0.06 means 6%. */
  readonly minMarginRate: number;
}

export type SupplierProfileId = 'SUPPLIER_ALPHA' | 'SUPPLIER_BETA';

export interface SupplierProfile {
  readonly supplierId: SupplierProfileId;
  readonly businessName: string;
  readonly agentName: string;
  readonly supplierOrigin: string;
  readonly deliveryHours: number;
  readonly deliveryStartHours: number;
  readonly deliveryEndHours: number;
  readonly deliveryLabel: string;
  /** Score in [0, 1], higher is more reliable. */
  readonly reliabilityScore: number;
  readonly discountTiers: readonly BulkDiscountTier[];
  readonly catalogue: readonly SupplierSku[];
}

export interface QuoteRequestLine {
  readonly productId: string;
  readonly quantity: number;
}

export interface QuoteRequest {
  readonly requestId: string;
  readonly requesterOrigin: string;
  readonly lines: readonly QuoteRequestLine[];
}

export type QuoteLineStatus = 'available' | 'insufficient' | 'not_carried';

export interface SupplierQuoteLine {
  readonly productId: string;
  readonly productName: string;
  readonly unit: string;
  readonly requestedQuantity: number;
  readonly availableQuantity: number;
  readonly fulfillableQuantity: number;
  readonly listUnitPrice: number;
  readonly discountPercent: number;
  readonly discountedUnitPrice: number;
  readonly lineListSubtotal: number;
  readonly lineDiscountAmount: number;
  readonly lineSubtotal: number;
  readonly status: QuoteLineStatus;
}

export type AvailabilityStatus = 'complete' | 'partial' | 'unavailable';

export type CounterOfferStatus = 'none' | 'accepted' | 'countered' | 'rejected';

export interface SupplierQuote {
  readonly quoteId: string;
  readonly supplierId: SupplierProfileId;
  readonly supplierName: string;
  readonly supplierOrigin: string;
  readonly currency: CurrencyCode;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly deliveryStart: string;
  readonly deliveryEnd: string;
  readonly deliveryHours: number;
  readonly deliveryLabel: string;
  readonly reliabilityScore: number;
  readonly lines: readonly SupplierQuoteLine[];
  readonly listSubtotal: number;
  readonly discountAmount: number;
  readonly finalTotal: number;
  readonly availabilityStatus: AvailabilityStatus;
  readonly counterOfferStatus: CounterOfferStatus;
  readonly counterOfferAppliedExtraDiscountPercent: number;
  readonly supplierNote: string;
}

export interface CounterOfferRequest {
  readonly quoteId: string;
  readonly extraDiscountPercent: number;
  readonly rationale: string;
}

export interface CounterOfferResult {
  readonly status: Exclude<CounterOfferStatus, 'none'>;
  readonly requestedExtraDiscountPercent: number;
  readonly appliedExtraDiscountPercent: number;
  readonly reason: string;
  readonly updatedQuote: SupplierQuote;
}

export interface ReservationRequest {
  readonly quoteId: string;
  readonly idempotencyKey: string;
  readonly requesterOrigin: string;
  readonly humanApproved: boolean;
  readonly allowPartialFulfillment: boolean;
}

export interface OrderReceiptLine {
  readonly productId: string;
  readonly productName: string;
  readonly unit: string;
  readonly quantity: number;
  readonly discountedUnitPrice: number;
  readonly lineSubtotal: number;
}

export interface OrderReceipt {
  readonly orderId: string;
  readonly idempotencyKey: string;
  readonly quoteId: string;
  readonly supplierId: SupplierProfileId;
  readonly supplierName: string;
  readonly supplierOrigin: string;
  readonly requesterOrigin: string;
  readonly currency: CurrencyCode;
  readonly status: 'confirmed';
  readonly reservedAt: string;
  readonly deliveryStart: string;
  readonly deliveryEnd: string;
  readonly deliveryLabel: string;
  readonly lines: readonly OrderReceiptLine[];
  readonly totalAmount: number;
  readonly integrityType: 'sha256-digest';
  readonly receiptDigestSha256: string;
}

export type ReservationFailureCode =
  | 'approval_required'
  | 'quote_mismatch'
  | 'supplier_mismatch'
  | 'quote_expired'
  | 'incomplete_quote'
  | 'no_fulfillable_items'
  | 'insufficient_stock';

export type ReservationResult =
  | {
      readonly ok: true;
      readonly idempotentReplay: boolean;
      readonly receipt: OrderReceipt;
    }
  | {
      readonly ok: false;
      readonly code: ReservationFailureCode;
      readonly message: string;
    };

export interface SupplierState {
  readonly supplierId: SupplierProfileId;
  readonly catalogue: readonly SupplierSku[];
  readonly receiptsByOrderId: Readonly<Record<string, OrderReceipt>>;
  readonly orderIdByIdempotencyKey: Readonly<Record<string, string>>;
}

export interface RetailInventoryUpdateResult {
  readonly updatedItems: readonly RetailInventoryItem[];
  readonly processedOrderIds: readonly string[];
  readonly applied: boolean;
  readonly reason: string;
}
