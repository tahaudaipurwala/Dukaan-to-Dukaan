import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CounterOfferResult,
  OrderReceipt,
  SupplierQuote,
} from '@dukaan/commerce-domain';
import { ActivityLogPanel } from './components/ActivityLogPanel.js';
import { CatalogueTable } from './components/CatalogueTable.js';
import { LocalActionWorkbench } from './components/LocalActionWorkbench.js';
import { ReservedOrdersPanel } from './components/ReservedOrdersPanel.js';
import { SupplierHeader } from './components/SupplierHeader.js';
import { getActiveWholesalerConfig } from './profiles/runtimeConfig.js';
import { generateQuoteForWholesaler, getSortedQuotes, processCounterOfferForWholesaler } from './quotes/index.js';
import {
  getSortedReceipts,
  processReservationForWholesaler,
  verifyReceiptIntegrity,
} from './reservations/index.js';
import type { ReservationOutcomeValue } from './reservations/index.js';
import {
  loadWholesalerState,
  mutateWholesalerStateAtomic,
  resetWholesalerState,
  subscribeCrossTabSync,
} from './storage/indexedDbStore.js';
import type {
  WholesalerCommandResult,
  WholesalerPersistedRecord,
  WholesalerStorageStatus,
} from './types/wholesaler.js';
import { registerWholesalerPageAdapter } from './agent/wholesaler-page-adapter.js';

export function App() {
  const { profile, descriptor } = useMemo(() => getActiveWholesalerConfig(), []);
  const [state, setState] = useState<WholesalerPersistedRecord | null>(null);
  const [storageStatus, setStorageStatus] = useState<WholesalerStorageStatus>({
    backend: 'indexeddb',
    crossTabSync: false,
    locksEnabled: false,
    warning: null,
  });

  const refreshFromStorage = useCallback(async () => {
    const loaded = await loadWholesalerState(profile, new Date().toISOString());
    setState(loaded.state);
    setStorageStatus(loaded.storageStatus);
  }, [profile]);

  useEffect(() => {
    document.title = `${profile.businessName} — Dukaan-to-Dukaan`;
    let cancelled = false;
    loadWholesalerState(profile, new Date().toISOString()).then((loaded) => {
      if (!cancelled) {
        setState(loaded.state);
        setStorageStatus(loaded.storageStatus);
      }
    });
    const unsubscribe = subscribeCrossTabSync(profile.supplierId, () => {
      void refreshFromStorage();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [profile, refreshFromStorage]);

  const handleGenerateQuote = useCallback(
    async (payload: unknown): Promise<WholesalerCommandResult<SupplierQuote>> => {
      const nowIso = new Date().toISOString();
      const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current) => {
        const res = generateQuoteForWholesaler(profile, current, payload, {
          nowIso,
          source: 'local-workbench',
        });
        return { nextState: res.state, result: res };
      });
      setState(outcome.nextState);
      setStorageStatus(outcome.storageStatus);
      return outcome.result;
    },
    [profile],
  );

  const handleCounterOffer = useCallback(
    async (
      payload: unknown,
      requesterOrigin: string | null,
    ): Promise<WholesalerCommandResult<CounterOfferResult>> => {
      const nowIso = new Date().toISOString();
      const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current) => {
        const res = processCounterOfferForWholesaler(profile, current, payload, {
          nowIso,
          requesterOrigin,
          source: 'local-workbench',
        });
        return { nextState: res.state, result: res };
      });
      setState(outcome.nextState);
      setStorageStatus(outcome.storageStatus);
      return outcome.result;
    },
    [profile],
  );

  const handleReserve = useCallback(
    async (payload: unknown): Promise<WholesalerCommandResult<ReservationOutcomeValue>> => {
      const nowIso = new Date().toISOString();
      const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current) => {
        const res = await processReservationForWholesaler(profile, current, payload, {
          nowIso,
          source: 'local-workbench',
        });
        return { nextState: res.state, result: res };
      });
      setState(outcome.nextState);
      setStorageStatus(outcome.storageStatus);
      return outcome.result;
    },
    [profile],
  );

  const handleResetDemo = useCallback(async () => {
    const res = await resetWholesalerState(profile, new Date().toISOString());
    setState(res.state);
    setStorageStatus(res.storageStatus);
  }, [profile]);

  const handleVerifyDigest = useCallback(async (receipt: OrderReceipt) => {
    return verifyReceiptIntegrity(receipt);
  }, []);


  // Phase 4: register the singleton page adapter consumed by site-actions.js
  useEffect(() => {
    if (!state) return;
    const current = state;
    const adapter = {
      catalogIds: () => current.catalogue.map((s) => s.productId),
      getCatalogue: (args?: { category?: string; search?: string }) => {
        const cat = args?.category;
        const catFilter: 'ALL' | 'FMCG' | 'Hardware' | 'Electrical' =
          cat === 'FMCG' || cat === 'Hardware' || cat === 'Electrical' ? cat : 'ALL';
        return {
          ok: true,
          profileId: profile.supplierId,
          displayName: profile.businessName,
          stateVersion: Date.parse(current.updatedAt),
          generatedAtIso: new Date().toISOString(),
          items: current.catalogue.filter((s) => {
            if (catFilter !== 'ALL' && s.category !== catFilter) return false;
            const needle = (args?.search ?? '').toLowerCase();
            if (!needle) return true;
            return (
              s.name.toLowerCase().includes(needle) ||
              s.productId.toLowerCase().includes(needle) ||
              s.category.toLowerCase().includes(needle)
            );
          }),
        };
      },
      checkAvailability: (args: { items: Array<{ productId: string; quantity: number }> }) => {
        const byId = new Map(current.catalogue.map((s) => [s.productId, s]));
        const results = args.items.map((req) => {
          const sku = byId.get(req.productId);
          if (!sku) {
            return { productId: req.productId, requestedQty: req.quantity, availableQty: 0, status: 'not_carried' as const };
          }
          const q = sku.availableQuantity;
          const status = q >= req.quantity ? 'available' : q > 0 ? 'partial' : 'out_of_stock';
          return { productId: req.productId, name: sku.name, requestedQty: req.quantity, availableQty: q, shortfallQty: Math.max(0, req.quantity - q), status };
        });
        return { ok: true, profileId: profile.supplierId, allAvailable: results.every((r) => r.status === 'available'), items: results };
      },
      generateBulkQuote: (args: { items: Array<{ productId: string; quantity: number }>; deliveryMode?: 'pickup' | 'delivery'; notes?: string }) =>
        handleGenerateQuote({
          requestId: `REQ-AGENT-${Date.now()}`,
          requesterOrigin: profile.supplierOrigin,
          lines: args.items,
        }),
      evaluateCounterOffer: async (args: { quoteId?: string; items?: Array<{ productId: string; quantity: number }>; requestedDiscountPp: number }) => {
        let quoteId = args.quoteId;
        if (!quoteId && args.items && args.items.length > 0) {
          const q = await handleGenerateQuote({
            requestId: `REQ-AGENT-PRE-${Date.now()}`,
            requesterOrigin: profile.supplierOrigin,
            lines: args.items,
          });
          if (q.ok) quoteId = q.value.quoteId;
        }
        if (!quoteId) return { ok: false, reason: 'quoteId required' };
        return handleCounterOffer(
          { quoteId, extraDiscountPercent: args.requestedDiscountPp, rationale: 'Buyer counter-offer via agent' },
          profile.supplierOrigin,
        );
      },
      checkReservation: (args: { quoteId: string; expectedVersion: number; idempotencyKey: string; approvalConfirmed: boolean }): { ok: true; summary: Record<string, unknown> } | { ok: false; reason: string; field?: string } => {
        const liveVersion = Date.parse(current.updatedAt);
        if (args.expectedVersion !== liveVersion) return { ok: false, reason: 'stale_version', field: 'expectedVersion' };
        if (!args.approvalConfirmed) return { ok: false, reason: 'approval_required', field: 'approvalConfirmed' };
        const q = current.activeQuotesById[args.quoteId];
        if (!q) return { ok: false, reason: 'quote_not_found', field: 'quoteId' };
        return { ok: true, summary: { quoteId: q.quoteId, supplierName: q.supplierName, finalTotal: q.finalTotal, availability: q.availabilityStatus, deliveryLabel: q.deliveryLabel, lines: q.lines.length } };
      },
      reserveOrder: (args: { quoteId: string; expectedVersion: number; idempotencyKey: string; approvalConfirmed: boolean }) =>
        handleReserve({
          quoteId: args.quoteId,
          idempotencyKey: args.idempotencyKey,
          requesterOrigin: profile.supplierOrigin,
          humanApproved: args.approvalConfirmed,
          allowPartialFulfillment: false,
        }),
      getOrderStatus: (args: { idempotencyKey?: string; orderId?: string }) => {
        const found = Object.values(current.receiptsByOrderId).find(
          (r) => (args.orderId && r.orderId === args.orderId) || (args.idempotencyKey && r.idempotencyKey === args.idempotencyKey),
        );
        return found ? { ok: true, receipt: found } : { ok: false, reason: 'not_found' };
      },
    };
    return registerWholesalerPageAdapter(adapter);
  }, [state, profile, handleGenerateQuote, handleCounterOffer, handleReserve]);

  if (!state) {
    return (
      <main className="app-shell">
        <div className="panel">Initialising {profile.businessName} demo store...</div>
      </main>
    );
  }

  const sortedQuotes = getSortedQuotes(state);
  const sortedReceipts = getSortedReceipts(state);

  return (
    <main className="app-shell">
      <SupplierHeader
        profile={profile}
        descriptor={descriptor}
        catalogueCount={state.catalogue.length}
        incomingRequestCount={state.incomingRequestCount}
        reservationCount={sortedReceipts.length}
        storageStatus={storageStatus}
        onResetDemo={handleResetDemo}
      />

      <CatalogueTable catalogue={state.catalogue} discountTiers={profile.discountTiers} />

      <LocalActionWorkbench
        catalogue={state.catalogue}
        quotes={sortedQuotes}
        onGenerateQuote={handleGenerateQuote}
        onCounterOffer={handleCounterOffer}
        onReserve={handleReserve}
      />

      <div className="two-col-grid">
        <ReservedOrdersPanel receipts={sortedReceipts} onVerifyDigest={handleVerifyDigest} />
        <ActivityLogPanel entries={state.activityLog} />
      </div>

      <footer className="app-footer">
        Dukaan-to-Dukaan · Fictional demo inventory priced in INR · Storage is browser-local per
        origin and is not globally synchronised across separate users.
      </footer>
    </main>
  );
}



