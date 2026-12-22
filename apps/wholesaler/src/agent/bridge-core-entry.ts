// apps/wholesaler/src/agent/bridge-core-entry.ts
// Runs in the hidden bridge iframe (no React mounted). Uses seed state per profile.
// Cross-origin reads reflect published seed catalogue/pricing rules; final
// reservation requires the supplier's own page/window (Phase 4b).

import type { SupplierProfileId, SupplierSku } from '@dukaan/commerce-domain';
import { toRetailerInput } from './retailer-input.js';
import { computeCatalogueSummary, filterCatalogue } from '../catalogue/index.js';
import { generateQuoteForWholesaler, processCounterOfferForWholesaler } from '../quotes/index.js';
import { resolveSupplierProfile } from '../profiles/index.js';
import { createSeedState } from '../storage/stateFactory.js';

type CategoryFilter = 'ALL' | 'FMCG' | 'Hardware' | 'Electrical';

function getProfileAndState() {
  const mode = (import.meta.env?.MODE ?? 'alpha') as string;
  const profileId: SupplierProfileId = mode === 'beta' ? 'SUPPLIER_BETA' : 'SUPPLIER_ALPHA';
  const profile = resolveSupplierProfile(profileId);
  const state = createSeedState(profile, new Date().toISOString());
  return { profile, state };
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
    note: "Cross-origin bridge read reflects published seed catalogue and pricing rules; final reservation requires the supplier's window or page.",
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
      requesterOrigin: 'http://127.0.0.1:4173',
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
      requesterOrigin: 'http://127.0.0.1:4173',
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
      requesterOrigin: 'http://127.0.0.1:4173',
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
    quote: quote,
    retailerInput: toRetailerInput(coRes.value.updatedQuote, args.deliveryMode ?? 'delivery'),
      counterOfferResult: coRes.value,
  };
}
