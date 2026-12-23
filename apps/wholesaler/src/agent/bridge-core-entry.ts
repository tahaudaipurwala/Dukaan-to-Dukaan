// apps/wholesaler/src/agent/bridge-core-entry.ts
// Runs in bridge/action-bridge.html (no React mounted).
// Read actions use published seed snapshots; WriteWindow reservation actions
// lazily open live IndexedDB state on the supplier's real origin when invoked.

import { formatINR } from '@dukaan/commerce-domain';
import type { SupplierProfileId, SupplierQuote, SupplierSku } from '@dukaan/commerce-domain';
import type { WholesalerPersistedRecord } from '../types/wholesaler.js';
import { toRetailerInput } from './retailer-input.js';
import { computeCatalogueSummary, filterCatalogue } from '../catalogue/index.js';
import { generateQuoteForWholesaler, processCounterOfferForWholesaler } from '../quotes/index.js';
import { resolveSupplierProfile } from '../profiles/index.js';
import {
  lookupReceiptByIdempotencyKey,
  processReservationForWholesaler,
} from '../reservations/index.js';
import {
  loadWholesalerState,
  mutateWholesalerStateAtomic,
} from '../storage/indexedDbStore.js';
import { createSeedState } from '../storage/stateFactory.js';

type CategoryFilter = 'ALL' | 'FMCG' | 'Hardware' | 'Electrical';

export interface BridgeOrderItem {
  readonly productId: string;
  readonly quantity: number;
}

export interface BridgeReservationRequest {
  readonly items: readonly BridgeOrderItem[];
  readonly deliveryMode?: 'pickup' | 'delivery';
  readonly allowPartialFulfillment?: boolean;
  readonly idempotencyKey?: string;
}

function getActiveProfile() {
  const mode = (import.meta.env?.MODE ?? 'alpha') as string;
  const profileId: SupplierProfileId = mode === 'beta' ? 'SUPPLIER_BETA' : 'SUPPLIER_ALPHA';
  const profile = resolveSupplierProfile(profileId);
  const themeHex = profileId === 'SUPPLIER_BETA' ? '#9A3412' : '#0F766E';
  return { profileId, profile, themeHex };
}

function getProfileAndState() {
  const { profile } = getActiveProfile();
  const state = createSeedState(profile, new Date().toISOString());
  return { profile, state };
}

function sanitizeCallerOrigin(callerOrigin?: string): string {
  if (typeof callerOrigin === 'string' && callerOrigin.trim().length > 0) {
    try {
      return new URL(callerOrigin).origin;
    } catch {
      return 'https://d2d-kirana-hub.netlify.app';
    }
  }
  return 'https://d2d-kirana-hub.netlify.app';
}

function makeBridgeIdempotencyKey(): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()
      : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `PO-BR-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function getSupplierMeta() {
  const { profileId, profile, themeHex } = getActiveProfile();
  return {
    supplierId: profileId,
    businessName: profile.businessName,
    supplierOrigin: profile.supplierOrigin,
    deliveryLabel: profile.deliveryLabel,
    deliveryHours: profile.deliveryHours,
    themeHex,
  };
}

export function getCatalogIds(): string[] {
  const { state } = getProfileAndState();
  return state.catalogue.map((sku: SupplierSku) => sku.productId);
}

export function readCatalogue(args: { category?: string; search?: string } = {}) {
  const { profile, state } = getProfileAndState();
  const cat = args.category;
  const catFilter: CategoryFilter =
    cat === 'FMCG' || cat === 'Hardware' || cat === 'Electrical' ? cat : 'ALL';
  const items = filterCatalogue(state.catalogue, args.search ?? '', catFilter);
  return {
    ok: true,
    source: 'seed_bridge_snapshot',
    profileId: profile.supplierId,
    displayName: profile.businessName,
    summary: computeCatalogueSummary(state),
    items,
    generatedAtIso: new Date().toISOString(),
    note: 'Cross-origin bridge read reflects published seed catalogue and pricing rules; reserve_order verifies live supplier stock in a confirmation window.',
  };
}

export function checkAvailability(args: { items: Array<{ productId: string; quantity: number }> }) {
  const { profile, state } = getProfileAndState();
  const byId = new Map<string, SupplierSku>(state.catalogue.map((sku) => [sku.productId, sku]));
  const results = args.items.map((req) => {
    const sku = byId.get(req.productId);
    if (!sku) {
      return {
        productId: req.productId,
        requestedQty: req.quantity,
        availableQty: 0,
        status: 'not_carried' as const,
      };
    }
    const availableQty = sku.availableQuantity;
    const status: 'available' | 'partial' | 'out_of_stock' =
      availableQty >= req.quantity ? 'available' : availableQty > 0 ? 'partial' : 'out_of_stock';
    return {
      productId: req.productId,
      name: sku.name,
      requestedQty: req.quantity,
      availableQty,
      shortfallQty: Math.max(0, req.quantity - availableQty),
      status,
    };
  });
  return {
    ok: true,
    source: 'seed_bridge_snapshot',
    profileId: profile.supplierId,
    displayName: profile.businessName,
    allAvailable: results.every((r) => r.status === 'available'),
    items: results,
  };
}

export function previewBulkQuote(args: {
  items: Array<{ productId: string; quantity: number }>;
  deliveryMode?: 'pickup' | 'delivery';
  notes?: string;
}) {
  const { profile, state } = getProfileAndState();
  const result = generateQuoteForWholesaler(
    profile,
    state,
    {
      requestId: `REQ-BRIDGE-${Date.now()}`,
      requesterOrigin: 'https://d2d-kirana-hub.netlify.app',
      lines: args.items,
    },
    { nowIso: new Date().toISOString(), source: 'agent-action' },
  );
  if (!result.ok) {
    return { ok: false, field: 'items', reason: result.error };
  }
  return {
    ok: true,
    source: 'seed_bridge_snapshot',
    profileId: profile.supplierId,
    displayName: profile.businessName,
    quote: result.value,
    retailerInput: toRetailerInput(result.value, args.deliveryMode ?? 'delivery'),
  };
}

export function previewCounterOffer(args: {
  items?: Array<{ productId: string; quantity: number }>;
  requestedDiscountPp: number;
  deliveryMode?: 'pickup' | 'delivery';
}) {
  if (!args.items || args.items.length === 0) {
    return {
      ok: false,
      field: 'items',
      reason: 'Provide items[] when evaluating a counter-offer across the stateless supplier bridge.',
    };
  }
  const { profile, state } = getProfileAndState();
  const quoteRes = generateQuoteForWholesaler(
    profile,
    state,
    {
      requestId: `REQ-BRIDGE-CO-${Date.now()}`,
      requesterOrigin: 'https://d2d-kirana-hub.netlify.app',
      lines: args.items,
    },
    { nowIso: new Date().toISOString(), source: 'agent-action' },
  );
  if (!quoteRes.ok) {
    return { ok: false, field: 'items', reason: quoteRes.error };
  }
  const quote = quoteRes.value;
  const stateWithQuote = {
    ...state,
    activeQuotesById: { ...state.activeQuotesById, [quote.quoteId]: quote },
  };
  const coRes = processCounterOfferForWholesaler(
    profile,
    stateWithQuote,
    {
      quoteId: quote.quoteId,
      extraDiscountPercent: args.requestedDiscountPp,
      rationale: 'Buyer counter-offer via agent bridge',
    },
    {
      nowIso: new Date().toISOString(),
      requesterOrigin: 'https://d2d-kirana-hub.netlify.app',
      source: 'agent-action',
    },
  );
  if (!coRes.ok) {
    return { ok: false, field: 'requestedDiscountPp', reason: coRes.error };
  }
  return {
    ok: true,
    source: 'seed_bridge_snapshot',
    profileId: profile.supplierId,
    displayName: profile.businessName,
    quote,
    retailerInput: toRetailerInput(coRes.value.updatedQuote, args.deliveryMode ?? 'delivery'),
    counterOfferResult: coRes.value,
  };
}

export async function previewLiveReservation(
  args: BridgeReservationRequest,
  callerOrigin?: string,
) {
  const { profileId, profile, themeHex } = getActiveProfile();
  if (!Array.isArray(args.items) || args.items.length === 0) {
    return { ok: false as const, reason: 'At least one SKU line item is required to reserve stock.' };
  }

  const nowIso = new Date().toISOString();
  const safeCaller = sanitizeCallerOrigin(callerOrigin);
  const deliveryMode = args.deliveryMode === 'pickup' ? 'pickup' : 'delivery';
  const allowPartial = Boolean(args.allowPartialFulfillment);
  const idempotencyKey =
    typeof args.idempotencyKey === 'string' && args.idempotencyKey.trim().length >= 4
      ? args.idempotencyKey.trim()
      : makeBridgeIdempotencyKey();

  const loaded = await loadWholesalerState(profile, nowIso);
  const state = loaded.state;

  const existing = lookupReceiptByIdempotencyKey(state, idempotencyKey);
  if (existing) {
    const replayStatus: SupplierQuote['availabilityStatus'] =
      state.activeQuotesById[existing.quoteId]?.availabilityStatus ?? 'complete';
    return {
      ok: true as const,
      idempotentReplay: true as const,
      supplierId: profileId,
      businessName: profile.businessName,
      themeHex,
      idempotencyKey,
      receipt: {
        orderId: existing.orderId,
        totalAmount: existing.totalAmount,
        totalFormatted: formatINR(existing.totalAmount),
        deliveryLabel: existing.deliveryLabel,
        availabilityStatus: replayStatus,
        receiptDigestSha256: existing.receiptDigestSha256,
      },
    };
  }

  const byId = new Map<string, SupplierSku>(state.catalogue.map((sku) => [sku.productId, sku]));
  const itemRows: Array<{
    productId: string;
    name: string;
    unit: string;
    requestedQty: number;
    availableQty: number;
    shortfallQty: number;
  }> = [];

  for (const req of args.items) {
    const sku = byId.get(req.productId);
    if (!sku) {
      return {
        ok: false as const,
        reason: `${profile.businessName} does not carry SKU ${req.productId}.`,
      };
    }
    if (!Number.isInteger(req.quantity) || req.quantity < 1) {
      return {
        ok: false as const,
        reason: `Quantity for ${req.productId} must be a positive integer.`,
      };
    }
    itemRows.push({
      productId: sku.productId,
      name: sku.name,
      unit: sku.unit,
      requestedQty: req.quantity,
      availableQty: sku.availableQuantity,
      shortfallQty: Math.max(0, req.quantity - sku.availableQuantity),
    });
  }

  if (itemRows.every((r) => r.availableQty === 0)) {
    return {
      ok: false as const,
      reason: 'All requested SKUs are currently out of stock in live inventory.',
    };
  }

  const quoteRes = generateQuoteForWholesaler(
    profile,
    state,
    {
      requestId: `REQ-BR-PREV-${Date.now().toString(36).toUpperCase()}`,
      requesterOrigin: safeCaller,
      lines: args.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
    },
    { nowIso, source: 'agent-action' },
  );
  if (!quoteRes.ok) {
    return { ok: false as const, reason: quoteRes.error };
  }

  const quote = quoteRes.value;
  if (!allowPartial && quote.availabilityStatus !== 'complete') {
    const shortfallSummary = itemRows
      .filter((r) => r.shortfallQty > 0)
      .map((r) => `${r.productId} (need ${r.requestedQty}, live avail ${r.availableQty})`)
      .join(', ');
    return {
      ok: false as const,
      reason: `Partial stock refused because allowPartialFulfillment is false. Shortfall: ${shortfallSummary || quote.supplierNote}.`,
    };
  }

  return {
    ok: true as const,
    idempotentReplay: false as const,
    supplierId: profileId,
    businessName: profile.businessName,
    supplierOrigin: profile.supplierOrigin,
    themeHex,
    deliveryMode,
    deliveryLabel: quote.deliveryLabel,
    allowPartialFulfillment: allowPartial,
    idempotencyKey,
    availabilityStatus: quote.availabilityStatus,
    listSubtotalFormatted: formatINR(quote.listSubtotal),
    discountFormatted: formatINR(quote.discountAmount),
    finalTotal: quote.finalTotal,
    finalTotalFormatted: formatINR(quote.finalTotal),
    supplierNote: quote.supplierNote,
    storageBackend: loaded.storageStatus.backend,
    itemRows,
  };
}

type BridgeCommitResult =
  | {
      readonly ok: true;
      readonly idempotentReplay: boolean;
      readonly receipt: {
        readonly orderId: string;
        readonly supplierId: SupplierProfileId;
        readonly supplierName: string;
        readonly totalAmount: number;
        readonly totalFormatted: string;
        readonly deliveryLabel: string;
        readonly availabilityStatus: SupplierQuote['availabilityStatus'];
        readonly receiptDigestSha256: string;
        readonly lineCount: number;
      };
    }
  | { readonly ok: false; readonly reason: string };

export async function commitLiveReservation(
  args: BridgeReservationRequest,
  callerOrigin?: string,
  effectiveIdempotencyKey?: string,
) {
  const { profileId, profile } = getActiveProfile();
  const nowIso = new Date().toISOString();
  const safeCaller = sanitizeCallerOrigin(callerOrigin);
  const allowPartial = Boolean(args.allowPartialFulfillment);
  const key =
    typeof effectiveIdempotencyKey === 'string' && effectiveIdempotencyKey.trim().length >= 4
      ? effectiveIdempotencyKey.trim()
      : typeof args.idempotencyKey === 'string' && args.idempotencyKey.trim().length >= 4
        ? args.idempotencyKey.trim()
        : makeBridgeIdempotencyKey();

  const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current: WholesalerPersistedRecord): Promise<{ readonly nextState: WholesalerPersistedRecord; readonly result: BridgeCommitResult }> => {
    const existing = lookupReceiptByIdempotencyKey(current, key);
    if (existing) {
      const replayStatus: SupplierQuote['availabilityStatus'] =
        current.activeQuotesById[existing.quoteId]?.availabilityStatus ?? 'complete';
      return {
        nextState: current,
        result: {
          ok: true as const,
          idempotentReplay: true,
          receipt: {
            orderId: existing.orderId,
            supplierId: profileId,
            supplierName: profile.businessName,
            totalAmount: existing.totalAmount,
            totalFormatted: formatINR(existing.totalAmount),
            deliveryLabel: existing.deliveryLabel,
            availabilityStatus: replayStatus,
            receiptDigestSha256: existing.receiptDigestSha256,
            lineCount: existing.lines.length,
          },
        },
      };
    }

    const quoteRes = generateQuoteForWholesaler(
      profile,
      current,
      {
        requestId: `REQ-BR-RES-${Date.now().toString(36).toUpperCase()}`,
        requesterOrigin: safeCaller,
        lines: args.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      },
      { nowIso, source: 'agent-action' },
    );
    if (!quoteRes.ok) {
      return {
        nextState: current,
        result: { ok: false as const, reason: quoteRes.error },
      };
    }

    const quote = quoteRes.value;
    if (!allowPartial && quote.availabilityStatus !== 'complete') {
      return {
        nextState: current,
        result: {
          ok: false as const,
          reason: `Live stock changed before confirmation (${quote.availabilityStatus}). Nothing was reserved.`,
        },
      };
    }

    const reserveRes = await processReservationForWholesaler(
      profile,
      quoteRes.state,
      {
        quoteId: quote.quoteId,
        idempotencyKey: key,
        requesterOrigin: safeCaller,
        humanApproved: true,
        allowPartialFulfillment: allowPartial,
      },
      { nowIso, source: 'agent-action' },
    );
    if (!reserveRes.ok) {
      return {
        nextState: current,
        result: { ok: false as const, reason: reserveRes.error },
      };
    }

    const { receipt, idempotentReplay } = reserveRes.value;
    return {
      nextState: reserveRes.state,
      result: {
        ok: true as const,
        idempotentReplay,
        receipt: {
          orderId: receipt.orderId,
          supplierId: profileId,
          supplierName: profile.businessName,
          totalAmount: receipt.totalAmount,
          totalFormatted: formatINR(receipt.totalAmount),
          deliveryLabel: receipt.deliveryLabel,
          availabilityStatus: quote.availabilityStatus,
          receiptDigestSha256: receipt.receiptDigestSha256,
          lineCount: receipt.lines.length,
        },
      },
    };
  });

  return outcome.result;
}