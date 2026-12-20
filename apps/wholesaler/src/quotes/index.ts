import {
  buildSupplierQuote,
  evaluateCounterOffer,
  formatINR,
} from '@dukaan/commerce-domain';
import type {
  CounterOfferResult,
  SupplierProfile,
  SupplierQuote,
} from '@dukaan/commerce-domain';
import {
  validateCounterOfferRequest,
  validateQuoteRequest,
  validateSupplierQuote,
} from '@dukaan/validation';
import { appendActivity, createActivityEntry, createShortId } from '../storage/stateFactory.js';
import type {
  WholesalerCommandResult,
  WholesalerEventSource,
  WholesalerPersistedRecord,
} from '../types/wholesaler.js';

export interface GenerateQuoteOptions {
  readonly nowIso: string;
  readonly quoteId?: string;
  readonly ttlMinutes?: number;
  readonly source: WholesalerEventSource;
}

export function generateQuoteForWholesaler(
  profile: SupplierProfile,
  state: WholesalerPersistedRecord,
  rawRequest: unknown,
  options: GenerateQuoteOptions,
): WholesalerCommandResult<SupplierQuote> {
  const validatedReq = validateQuoteRequest(rawRequest);
  if (!validatedReq.ok) {
    const errorMsg = validatedReq.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: null,
      summary: `Rejected invalid quote request (${validatedReq.errors.length} issue(s)).`,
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

  const liveProfile: SupplierProfile = {
    ...profile,
    catalogue: state.catalogue,
  };
  const prefix = profile.supplierId === 'SUPPLIER_BETA' ? 'Q-BETA' : 'Q-ALPHA';
  const quoteId = options.quoteId ?? createShortId(prefix);

  let quote: SupplierQuote;
  try {
    quote = buildSupplierQuote(liveProfile, validatedReq.value, {
      quoteId,
      nowIso: options.nowIso,
      ttlMinutes: options.ttlMinutes,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected quote build error.';
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: validatedReq.value.requesterOrigin,
      summary: `Quote generation failed: ${message}`,
      detail: { request: validatedReq.value, message },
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

  const checkedQuote = validateSupplierQuote(quote);
  if (!checkedQuote.ok) {
    const errorMsg = checkedQuote.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: validatedReq.value.requesterOrigin,
      summary: `Internal quote failed math validation: ${errorMsg}`,
      detail: { errors: checkedQuote.errors, quote },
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

  const entry = createActivityEntry({
    id: createShortId('EVT'),
    timestamp: options.nowIso,
    category: 'quote',
    source: options.source,
    requesterOrigin: validatedReq.value.requesterOrigin,
    summary: `Issued ${quote.quoteId} (${quote.availabilityStatus}) for ${quote.lines.length} SKU(s) — ${formatINR(quote.finalTotal)}`,
    detail: { request: validatedReq.value, quote },
  });

  return {
    ok: true,
    value: quote,
    state: {
      ...state,
      activeQuotesById: {
        ...state.activeQuotesById,
        [quote.quoteId]: quote,
      },
      activityLog: appendActivity(state.activityLog, entry),
      incomingRequestCount: state.incomingRequestCount + 1,
      updatedAt: options.nowIso,
    },
  };
}

export interface CounterOfferOptions {
  readonly nowIso: string;
  readonly requesterOrigin: string | null;
  readonly source: WholesalerEventSource;
}

export function processCounterOfferForWholesaler(
  profile: SupplierProfile,
  state: WholesalerPersistedRecord,
  rawRequest: unknown,
  options: CounterOfferOptions,
): WholesalerCommandResult<CounterOfferResult> {
  const validatedReq = validateCounterOfferRequest(rawRequest);
  if (!validatedReq.ok) {
    const errorMsg = validatedReq.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: options.requesterOrigin,
      summary: `Rejected invalid counter-offer request.`,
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
    const message = `Quote "${validatedReq.value.quoteId}" was not found for this supplier.`;
    const entry = createActivityEntry({
      id: createShortId('EVT'),
      timestamp: options.nowIso,
      category: 'error',
      source: options.source,
      requesterOrigin: options.requesterOrigin,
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

  const liveProfile: SupplierProfile = {
    ...profile,
    catalogue: state.catalogue,
  };
  const result = evaluateCounterOffer(liveProfile, targetQuote, validatedReq.value, options.nowIso);

  const entry = createActivityEntry({
    id: createShortId('EVT'),
    timestamp: options.nowIso,
    category: 'counter_offer',
    source: options.source,
    requesterOrigin: options.requesterOrigin,
    summary: `Counter-offer on ${targetQuote.quoteId}: ${result.status.toUpperCase()} (asked +${validatedReq.value.extraDiscountPercent}%, applied +${result.appliedExtraDiscountPercent}%).`,
    detail: { request: validatedReq.value, result },
  });

  return {
    ok: true,
    value: result,
    state: {
      ...state,
      activeQuotesById: {
        ...state.activeQuotesById,
        [result.updatedQuote.quoteId]: result.updatedQuote,
      },
      activityLog: appendActivity(state.activityLog, entry),
      incomingRequestCount: state.incomingRequestCount + 1,
      updatedAt: options.nowIso,
    },
  };
}

export function getSortedQuotes(state: WholesalerPersistedRecord): readonly SupplierQuote[] {
  return Object.values(state.activeQuotesById).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}
