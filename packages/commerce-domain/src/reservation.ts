import type {
  OrderReceipt,
  OrderReceiptLine,
  ReservationRequest,
  ReservationResult,
  SupplierQuote,
  SupplierState,
} from './types.js';

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const pairs = sortedKeys.map((key) => `${JSON.stringify(key)}:${canonicalizeJson(record[key])}`);
  return `{${pairs.join(',')}}`;
}

function receiptDigestPayload(receipt: Omit<OrderReceipt, 'receiptDigestSha256'>): string {
  return canonicalizeJson(receipt);
}

export async function computeSha256Hex(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment.');
  }
  const encoded = new TextEncoder().encode(input);
  const buffer = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buffer).set(encoded);
  const hashBuffer = await subtle.digest('SHA-256', buffer);
  const hashBytes = new Uint8Array(hashBuffer);
  return Array.from(hashBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyReceiptDigest(receipt: OrderReceipt): Promise<boolean> {
  const { receiptDigestSha256, ...unsignedFields } = receipt;
  if (!/^[a-f0-9]{64}$/.test(receiptDigestSha256)) {
    return false;
  }
  const recomputed = await computeSha256Hex(receiptDigestPayload(unsignedFields));
  return recomputed === receiptDigestSha256;
}

export function findReceiptByIdempotencyKey(
  state: SupplierState,
  idempotencyKey: string,
): OrderReceipt | null {
  const existingOrderId = state.orderIdByIdempotencyKey[idempotencyKey];
  if (!existingOrderId) {
    return null;
  }
  return state.receiptsByOrderId[existingOrderId] ?? null;
}

export interface ReserveOrderOutcome {
  readonly result: ReservationResult;
  readonly nextState: SupplierState;
}

export async function reserveOrder(
  state: SupplierState,
  quote: SupplierQuote,
  request: ReservationRequest,
  options: { readonly orderId: string; readonly nowIso: string },
): Promise<ReserveOrderOutcome> {
  // 1. Idempotency replay check runs BEFORE stock/expiry re-deduction
  const existingReceipt = findReceiptByIdempotencyKey(state, request.idempotencyKey);
  if (existingReceipt) {
    return {
      result: {
        ok: true,
        idempotentReplay: true,
        receipt: existingReceipt,
      },
      nextState: state,
    };
  }

  const fail = (
    code: Extract<ReservationResult, { ok: false }>['code'],
    message: string,
  ): ReserveOrderOutcome => ({
    result: { ok: false, code, message },
    nextState: state,
  });

  // 2. Human-in-the-loop approval & identity validation
  if (!request.humanApproved) {
    return fail('approval_required', 'Reservation rejected: explicit human approval is required.');
  }
  if (quote.quoteId !== request.quoteId) {
    return fail('quote_mismatch', 'Reservation rejected: quoteId mismatch.');
  }
  if (quote.supplierId !== state.supplierId) {
    return fail('supplier_mismatch', 'Reservation rejected: supplier does not own this quotation.');
  }
  if (Date.parse(options.nowIso) > Date.parse(quote.expiresAt)) {
    return fail('quote_expired', `Reservation rejected: quote ${quote.quoteId} has expired.`);
  }
  if (quote.availabilityStatus === 'unavailable') {
    return fail('no_fulfillable_items', 'Reservation rejected: zero items are fulfillable.');
  }
  if (quote.availabilityStatus !== 'complete' && !request.allowPartialFulfillment) {
    return fail(
      'incomplete_quote',
      'Reservation rejected: partial fulfilment requires explicit approval.',
    );
  }

  // 3. Revalidate live catalogue stock atomically (reject entire order on shortfall)
  const requiredBySku = new Map<string, number>();
  const receiptLines: OrderReceiptLine[] = [];

  for (const line of quote.lines) {
    if (line.fulfillableQuantity <= 0) {
      continue;
    }
    requiredBySku.set(
      line.productId,
      (requiredBySku.get(line.productId) ?? 0) + line.fulfillableQuantity,
    );
    receiptLines.push({
      productId: line.productId,
      productName: line.productName,
      unit: line.unit,
      quantity: line.fulfillableQuantity,
      discountedUnitPrice: line.discountedUnitPrice,
      lineSubtotal: line.lineSubtotal,
    });
  }

  if (receiptLines.length === 0) {
    return fail('no_fulfillable_items', 'Reservation rejected: quote contains no fulfillable lines.');
  }

  const skuById = new Map(state.catalogue.map((sku) => [sku.productId, sku]));
  for (const [productId, neededQty] of requiredBySku.entries()) {
    const liveSku = skuById.get(productId);
    if (!liveSku || liveSku.availableQuantity < neededQty) {
      const avail = liveSku?.availableQuantity ?? 0;
      return fail(
        'insufficient_stock',
        `Insufficient live stock for ${productId}: need ${neededQty}, available ${avail}.`,
      );
    }
  }

  // 4. Commit inventory decrement and compute canonical SHA-256 digest
  const updatedCatalogue = state.catalogue.map((sku) => {
    const deduct = requiredBySku.get(sku.productId) ?? 0;
    if (deduct === 0) {
      return sku;
    }
    return {
      ...sku,
      availableQuantity: sku.availableQuantity - deduct,
    };
  });

  const unsignedReceipt: Omit<OrderReceipt, 'receiptDigestSha256'> = {
    orderId: options.orderId,
    idempotencyKey: request.idempotencyKey,
    quoteId: quote.quoteId,
    supplierId: state.supplierId,
    supplierName: quote.supplierName,
    supplierOrigin: quote.supplierOrigin,
    requesterOrigin: request.requesterOrigin,
    currency: 'INR',
    status: 'confirmed',
    reservedAt: options.nowIso,
    deliveryStart: quote.deliveryStart,
    deliveryEnd: quote.deliveryEnd,
    deliveryLabel: quote.deliveryLabel,
    lines: receiptLines,
    totalAmount: quote.finalTotal,
    integrityType: 'sha256-digest',
  };

  const receiptDigestSha256 = await computeSha256Hex(receiptDigestPayload(unsignedReceipt));
  const receipt: OrderReceipt = {
    ...unsignedReceipt,
    receiptDigestSha256,
  };

  return {
    result: {
      ok: true,
      idempotentReplay: false,
      receipt,
    },
    nextState: {
      supplierId: state.supplierId,
      catalogue: updatedCatalogue,
      receiptsByOrderId: {
        ...state.receiptsByOrderId,
        [receipt.orderId]: receipt,
      },
      orderIdByIdempotencyKey: {
        ...state.orderIdByIdempotencyKey,
        [request.idempotencyKey]: receipt.orderId,
      },
    },
  };
}
