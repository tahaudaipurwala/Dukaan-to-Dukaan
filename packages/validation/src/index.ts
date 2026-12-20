import {
  applyDiscountBpsPaise,
  MAX_COUNTER_EXTRA_DISCOUNT_PERCENT,
  MIN_COUNTER_EXTRA_DISCOUNT_PERCENT,
  percentToBps,
  toPaise,
} from '@dukaan/commerce-domain';
import type {
  CounterOfferRequest,
  OrderReceipt,
  QuoteRequest,
  ReservationRequest,
  SupplierQuote,
} from '@dukaan/commerce-domain';

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly ValidationIssue[] };

const PRODUCT_ID_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,40}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isValidHttpOrigin(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin === value
    );
  } catch {
    return false;
  }
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function validateQuoteRequest(input: unknown): ValidationResult<QuoteRequest> {
  const errors: ValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'Expected an object.' }] };
  }
  if (!isNonEmptyString(input['requestId'])) {
    errors.push({ path: 'requestId', message: 'Required non-empty string.' });
  }
  if (!isValidHttpOrigin(input['requesterOrigin'])) {
    errors.push({ path: 'requesterOrigin', message: 'Expected exact http(s) origin.' });
  }
  const lines = input['lines'];
  if (!Array.isArray(lines) || lines.length === 0) {
    errors.push({ path: 'lines', message: 'Must be a non-empty array.' });
  } else {
    lines.forEach((line, index) => {
      if (!isRecord(line)) {
        errors.push({ path: `lines[${index}]`, message: 'Expected an object.' });
        return;
      }
      const productId = line['productId'];
      if (typeof productId !== 'string' || !PRODUCT_ID_PATTERN.test(productId)) {
        errors.push({
          path: `lines[${index}].productId`,
          message: 'Invalid productId format.',
        });
      }
      const qty = line['quantity'];
      if (typeof qty !== 'number' || !Number.isInteger(qty) || qty <= 0) {
        errors.push({
          path: `lines[${index}].quantity`,
          message: 'Must be a positive integer.',
        });
      }
    });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input as unknown as QuoteRequest };
}

export function validateCounterOfferRequest(
  input: unknown,
): ValidationResult<CounterOfferRequest> {
  const errors: ValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'Expected an object.' }] };
  }
  if (!isNonEmptyString(input['quoteId'])) {
    errors.push({ path: 'quoteId', message: 'Required non-empty string.' });
  }
  const extra = input['extraDiscountPercent'];
  if (
    typeof extra !== 'number' ||
    !Number.isFinite(extra) ||
    extra < MIN_COUNTER_EXTRA_DISCOUNT_PERCENT ||
    extra > MAX_COUNTER_EXTRA_DISCOUNT_PERCENT
  ) {
    errors.push({
      path: 'extraDiscountPercent',
      message: `Must be a number in [${MIN_COUNTER_EXTRA_DISCOUNT_PERCENT}, ${MAX_COUNTER_EXTRA_DISCOUNT_PERCENT}].`,
    });
  }
  if (!isNonEmptyString(input['rationale'])) {
    errors.push({ path: 'rationale', message: 'Required non-empty string.' });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input as unknown as CounterOfferRequest };
}

export function validateReservationRequest(
  input: unknown,
): ValidationResult<ReservationRequest> {
  const errors: ValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'Expected an object.' }] };
  }
  if (!isNonEmptyString(input['quoteId'])) {
    errors.push({ path: 'quoteId', message: 'Required non-empty string.' });
  }
  if (!isNonEmptyString(input['idempotencyKey'])) {
    errors.push({ path: 'idempotencyKey', message: 'Required non-empty string.' });
  }
  if (!isValidHttpOrigin(input['requesterOrigin'])) {
    errors.push({ path: 'requesterOrigin', message: 'Expected exact http(s) origin.' });
  }
  if (typeof input['humanApproved'] !== 'boolean') {
    errors.push({ path: 'humanApproved', message: 'Must be a boolean.' });
  }
  if (typeof input['allowPartialFulfillment'] !== 'boolean') {
    errors.push({ path: 'allowPartialFulfillment', message: 'Must be a boolean.' });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input as unknown as ReservationRequest };
}

export function validateSupplierQuote(input: unknown): ValidationResult<SupplierQuote> {
  const errors: ValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'Expected an object.' }] };
  }
  if (!isNonEmptyString(input['quoteId'])) {
    errors.push({ path: 'quoteId', message: 'Required non-empty string.' });
  }
  const supplierId = input['supplierId'];
  if (supplierId !== 'SUPPLIER_ALPHA' && supplierId !== 'SUPPLIER_BETA') {
    errors.push({ path: 'supplierId', message: 'Unknown supplierId.' });
  }
  if (!isNonEmptyString(input['supplierName'])) {
    errors.push({ path: 'supplierName', message: 'Required non-empty string.' });
  }
  if (!isValidHttpOrigin(input['supplierOrigin'])) {
    errors.push({ path: 'supplierOrigin', message: 'Expected exact http(s) origin.' });
  }
  if (input['currency'] !== 'INR') {
    errors.push({ path: 'currency', message: 'Currency must be INR.' });
  }
  for (const field of ['createdAt', 'expiresAt', 'deliveryStart', 'deliveryEnd'] as const) {
    if (!isValidIsoTimestamp(input[field])) {
      errors.push({ path: field, message: 'Invalid ISO timestamp.' });
    }
  }
  if (!isFiniteNonNegative(input['deliveryHours'])) {
    errors.push({ path: 'deliveryHours', message: 'Must be a non-negative finite number.' });
  }
  const rel = input['reliabilityScore'];
  if (typeof rel !== 'number' || !Number.isFinite(rel) || rel < 0 || rel > 1) {
    errors.push({ path: 'reliabilityScore', message: 'Must be within [0, 1].' });
  }

  const lines = input['lines'];
  let sumListPaise = 0;
  let sumFinalPaise = 0;
  let allComplete = true;
  let anyFulfillable = false;

  if (!Array.isArray(lines) || lines.length === 0) {
    errors.push({ path: 'lines', message: 'Must be a non-empty array.' });
  } else {
    lines.forEach((line, index) => {
      if (!isRecord(line)) {
        errors.push({ path: `lines[${index}]`, message: 'Expected an object.' });
        return;
      }
      const reqQty = line['requestedQuantity'];
      const availQty = line['availableQuantity'];
      const fulQty = line['fulfillableQuantity'];
      const listUnit = line['listUnitPrice'];
      const discPct = line['discountPercent'];
      const discUnit = line['discountedUnitPrice'];
      const lineList = line['lineListSubtotal'];
      const lineDisc = line['lineDiscountAmount'];
      const lineSub = line['lineSubtotal'];
      const status = line['status'];

      if (
        typeof reqQty !== 'number' ||
        typeof availQty !== 'number' ||
        typeof fulQty !== 'number' ||
        !Number.isInteger(reqQty) ||
        !Number.isInteger(availQty) ||
        !Number.isInteger(fulQty) ||
        reqQty <= 0 ||
        availQty < 0 ||
        fulQty < 0 ||
        fulQty > Math.min(reqQty, availQty)
      ) {
        errors.push({
          path: `lines[${index}].fulfillableQuantity`,
          message: 'Quantity values are inconsistent or exceed available stock.',
        });
        return;
      }

      if (status !== 'available' && status !== 'insufficient' && status !== 'not_carried') {
        errors.push({ path: `lines[${index}].status`, message: 'Invalid line status.' });
        return;
      }

      if (status !== 'available') {
        allComplete = false;
      }
      if (fulQty > 0) {
        anyFulfillable = true;
      }

      if (
        !isFiniteNonNegative(listUnit) ||
        !isFiniteNonNegative(discPct) ||
        discPct > 100 ||
        !isFiniteNonNegative(discUnit) ||
        !isFiniteNonNegative(lineList) ||
        !isFiniteNonNegative(lineDisc) ||
        !isFiniteNonNegative(lineSub)
      ) {
        errors.push({ path: `lines[${index}]`, message: 'Invalid numeric price fields.' });
        return;
      }

      if (fulQty > 0) {
        const expectedDiscUnitPaise = applyDiscountBpsPaise(toPaise(listUnit), percentToBps(discPct));
        const expectedListPaise = toPaise(listUnit) * fulQty;
        const expectedFinalPaise = expectedDiscUnitPaise * fulQty;

        if (toPaise(discUnit) !== expectedDiscUnitPaise) {
          errors.push({
            path: `lines[${index}].discountedUnitPrice`,
            message: 'Price does not match list price and discount percentage.',
          });
        }
        if (toPaise(lineList) !== expectedListPaise) {
          errors.push({
            path: `lines[${index}].lineListSubtotal`,
            message: 'Line list subtotal arithmetic mismatch.',
          });
        }
        if (toPaise(lineSub) !== expectedFinalPaise) {
          errors.push({
            path: `lines[${index}].lineSubtotal`,
            message: 'Line subtotal arithmetic mismatch.',
          });
        }
        if (toPaise(lineDisc) !== expectedListPaise - expectedFinalPaise) {
          errors.push({
            path: `lines[${index}].lineDiscountAmount`,
            message: 'Line discount arithmetic mismatch.',
          });
        }

        sumListPaise += expectedListPaise;
        sumFinalPaise += expectedFinalPaise;
      }
    });
  }

  const expectedStatus = allComplete
    ? 'complete'
    : anyFulfillable
      ? 'partial'
      : 'unavailable';
  if (input['availabilityStatus'] !== expectedStatus) {
    errors.push({
      path: 'availabilityStatus',
      message: `Expected "${expectedStatus}" based on line statuses.`,
    });
  }

  if (
    !isFiniteNonNegative(input['listSubtotal']) ||
    !isFiniteNonNegative(input['discountAmount']) ||
    !isFiniteNonNegative(input['finalTotal'])
  ) {
    errors.push({ path: 'finalTotal', message: 'Quote total fields must be non-negative numbers.' });
  } else {
    if (toPaise(input['listSubtotal']) !== sumListPaise) {
      errors.push({ path: 'listSubtotal', message: 'Does not equal sum of line list subtotals.' });
    }
    if (toPaise(input['finalTotal']) !== sumFinalPaise) {
      errors.push({ path: 'finalTotal', message: 'Does not equal sum of line subtotals.' });
    }
    if (toPaise(input['discountAmount']) !== sumListPaise - sumFinalPaise) {
      errors.push({ path: 'discountAmount', message: 'Does not equal listSubtotal - finalTotal.' });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input as unknown as SupplierQuote };
}

export function validateOrderReceipt(input: unknown): ValidationResult<OrderReceipt> {
  const errors: ValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'Expected an object.' }] };
  }
  if (!isNonEmptyString(input['orderId'])) {
    errors.push({ path: 'orderId', message: 'Required non-empty string.' });
  }
  if (!isNonEmptyString(input['idempotencyKey'])) {
    errors.push({ path: 'idempotencyKey', message: 'Required non-empty string.' });
  }
  if (input['status'] !== 'confirmed') {
    errors.push({ path: 'status', message: 'Receipt status must be "confirmed".' });
  }
  if (input['currency'] !== 'INR') {
    errors.push({ path: 'currency', message: 'Currency must be INR.' });
  }
  if (input['integrityType'] !== 'sha256-digest') {
    errors.push({ path: 'integrityType', message: 'Integrity type must be "sha256-digest".' });
  }
  const digest = input['receiptDigestSha256'];
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) {
    errors.push({ path: 'receiptDigestSha256', message: 'Expected 64-char lowercase hex SHA-256.' });
  }
  if (!isFiniteNonNegative(input['totalAmount'])) {
    errors.push({ path: 'totalAmount', message: 'Expected non-negative totalAmount.' });
  }
  if (!Array.isArray(input['lines']) || input['lines'].length === 0) {
    errors.push({ path: 'lines', message: 'Must contain at least one fulfilled line.' });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input as unknown as OrderReceipt };
}
