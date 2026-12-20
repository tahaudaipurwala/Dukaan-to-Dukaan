import {
  findReceiptByIdempotencyKey,
  formatINR,
  reserveOrder,
  verifyReceiptDigest,
} from '@dukaan/commerce-domain';
import type { OrderReceipt, SupplierProfile } from '@dukaan/commerce-domain';
import { validateReservationRequest } from '@dukaan/validation';
import { appendActivity, createActivityEntry, createShortId } from '../storage/stateFactory.js';
import type {
  WholesalerCommandResult,
  WholesalerEventSource,
  WholesalerPersistedRecord,
} from '../types/wholesaler.js';

export interface ReservationOutcomeValue {
  readonly idempotentReplay: boolean;
  readonly receipt: OrderReceipt;
}

export interface ProcessReservationOptions {
  readonly nowIso: string;
  readonly orderId?: string;
  readonly source: WholesalerEventSource;
}

export async function processReservationForWholesaler(
  profile: SupplierProfile,
  state: WholesalerPersistedRecord,
  rawRequest: unknown,
  options: ProcessReservationOptions,
): Promise<WholesalerCommandResult<ReservationOutcomeValue>> {
  const validatedReq = validateReservationRequest(rawRequest);
  if (!validatedReq.ok) {
    const errorMsg = validatedReq.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: null,
      summary: 'Rejected malformed reservation request.',
      detail: { errors: validatedReq.errors, rawRequest },
    });
    return {
      ok: false,
      error: errorMsg,
      state: {
        ...state,
        activityLog: appendActivity(state.activityLog, entry),
        updatedAt: options.nowIso,
      },
    };
  }

  const targetQuote = state.activeQuotesById[validatedReq.value.quoteId];
  if (!targetQuote) {
    const message = `Cannot reserve: quote "${validatedReq.value.quoteId}" was not issued by ${profile.businessName}.`;
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: validatedReq.value.requesterOrigin,
      summary: message,
      detail: { request: validatedReq.value },
    });
    return {
      ok: false,
      error: message,
      state: {
        ...state,
        activityLog: appendActivity(state.activityLog, entry),
        updatedAt: options.nowIso,
      },
    };
  }

  const orderPrefix = profile.supplierId === 'SUPPLIER_BETA' ? 'ORD-BETA' : 'ORD-ALPHA';
  const orderId = options.orderId ?? createShortId(orderPrefix);

  const outcome = await reserveOrder(state, targetQuote, validatedReq.value, {
    orderId,
    nowIso: options.nowIso,
  });

  if (!outcome.result.ok) {
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: validatedReq.value.requesterOrigin,
      summary: `Reservation blocked (${outcome.result.code}): ${outcome.result.message}`,
      detail: { request: validatedReq.value, failure: outcome.result },
    });
    return {
      ok: false,
      error: outcome.result.message,
      state: {
        ...state,
        activityLog: appendActivity(state.activityLog, entry),
        incomingRequestCount: state.incomingRequestCount + 1,
        updatedAt: options.nowIso,
      },
    };
  }

  const replayNote = outcome.result.idempotentReplay ? ' (idempotent replay — stock unchanged)' : '';
  const entry = createActivityEntry({
    id: createShortId('EVT'),
    timestamp: options.nowIso,
    category: 'reservation',
    source: options.source,
    requesterOrigin: validatedReq.value.requesterOrigin,
    summary: `Confirmed ${outcome.result.receipt.orderId} for ${formatINR(outcome.result.receipt.totalAmount)}${replayNote}.`,
    detail: {
      request: validatedReq.value,
      idempotentReplay: outcome.result.idempotentReplay,
      receipt: outcome.result.receipt,
    },
  });

  return {
    ok: true,
    value: {
      idempotentReplay: outcome.result.idempotentReplay,
      receipt: outcome.result.receipt,
    },
    state: {
      ...state,
      catalogue: outcome.nextState.catalogue,
      receiptsByOrderId: outcome.nextState.receiptsByOrderId,
      orderIdByIdempotencyKey: outcome.nextState.orderIdByIdempotencyKey,
      activityLog: appendActivity(state.activityLog, entry),
      incomingRequestCount: state.incomingRequestCount + 1,
      updatedAt: options.nowIso,
    },
  };
}

export function getSortedReceipts(state: WholesalerPersistedRecord): readonly OrderReceipt[] {
  return Object.values(state.receiptsByOrderId).sort(
    (a, b) => Date.parse(b.reservedAt) - Date.parse(a.reservedAt),
  );
}

export function lookupReceiptByIdempotencyKey(
  state: WholesalerPersistedRecord,
  idempotencyKey: string,
): OrderReceipt | null {
  return findReceiptByIdempotencyKey(state, idempotencyKey);
}

export async function verifyReceiptIntegrity(receipt: OrderReceipt): Promise<boolean> {
  return verifyReceiptDigest(receipt);
}
