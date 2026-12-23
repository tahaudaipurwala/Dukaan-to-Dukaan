import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CounterOfferResult,
  OrderReceipt,
  SupplierQuote,
} from '@dukaan/commerce-domain';
import { computeCatalogueSummary, filterCatalogue, getSkuStockStatus } from './catalogue/index.js';
import { ActivityLogPanel } from './components/ActivityLogPanel.js';
import { CatalogueTable } from './components/CatalogueTable.js';
import { Icon } from './components/Icons.js';
import { LocalActionWorkbench } from './components/LocalActionWorkbench.js';
import { ReservedOrdersPanel } from './components/ReservedOrdersPanel.js';
import { ScrollReveal } from './components/ScrollReveal.js';
import { SupplierHeader } from './components/SupplierHeader.js';
import { getActiveWholesalerConfig } from './profiles/runtimeConfig.js';
import {
  generateQuoteForWholesaler,
  getSortedQuotes,
  processCounterOfferForWholesaler,
} from './quotes/index.js';
import {
  getSortedReceipts,
  lookupReceiptByIdempotencyKey,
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

interface AdapterContract {
  catalogIds: () => string[];
  getCatalogue: (args?: { category?: string; search?: string }) => unknown;
  checkAvailability: (args: { items: Array<{ productId: string; quantity: number }> }) => unknown;
  generateBulkQuote: (args: {
    items: Array<{ productId: string; quantity: number }>;
    deliveryMode?: 'pickup' | 'delivery';
    notes?: string;
  }) => Promise<unknown>;
  evaluateCounterOffer: (args: {
    quoteId?: string;
    items?: Array<{ productId: string; quantity: number }>;
    requestedDiscountPp: number;
    deliveryMode?: 'pickup' | 'delivery';
  }) => Promise<unknown>;
  checkReservation: (args: {
    quoteId: string;
    expectedVersion: number;
    idempotencyKey: string;
    approvalConfirmed: boolean;
  }) => { ok: true; summary: Record<string, unknown> } | { ok: false; reason: string; field?: string };
  reserveOrder: (args: {
    quoteId: string;
    expectedVersion: number;
    idempotencyKey: string;
    approvalConfirmed: boolean;
  }) => Promise<unknown>;
  getOrderStatus: (args: { idempotencyKey?: string; orderId?: string }) => unknown;
}

export function App() {
  const { profile, descriptor } = useMemo(() => getActiveWholesalerConfig(), []);
  const [state, setState] = useState<WholesalerPersistedRecord | null>(null);
  const [storageStatus, setStorageStatus] = useState<WholesalerStorageStatus>({
    backend: 'indexeddb',
    crossTabSync: false,
    locksEnabled: false,
    warning: null,
  });

  const stateRef = useRef<WholesalerPersistedRecord | null>(null);
  const versionRef = useRef(1);
  stateRef.current = state;

  const commitState = useCallback((next: WholesalerPersistedRecord, status: WholesalerStorageStatus) => {
    versionRef.current += 1;
    stateRef.current = next;
    setState(next);
    setStorageStatus(status);
  }, []);

  const refreshFromStorage = useCallback(async () => {
    const loaded = await loadWholesalerState(profile, new Date().toISOString());
    commitState(loaded.state, loaded.storageStatus);
  }, [profile, commitState]);

  useEffect(() => {
    document.title = `${profile.businessName} \u2014 Dukaan-to-Dukaan`;
    document.documentElement.dataset.supplier = profile.supplierId;
    let cancelled = false;
    loadWholesalerState(profile, new Date().toISOString()).then((loaded) => {
      if (!cancelled) {
        stateRef.current = loaded.state;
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

  const runQuote = useCallback(
    async (
      payload: unknown,
      source: 'local-workbench' | 'agent-action',
    ): Promise<WholesalerCommandResult<SupplierQuote>> => {
      const nowIso = new Date().toISOString();
      const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current) => {
        const res = generateQuoteForWholesaler(profile, current, payload, { nowIso, source });
        return { nextState: res.state, result: res };
      });
      commitState(outcome.nextState, outcome.storageStatus);
      return outcome.result;
    },
    [profile, commitState],
  );

  const runCounter = useCallback(
    async (
      payload: unknown,
      requesterOrigin: string | null,
      source: 'local-workbench' | 'agent-action',
    ): Promise<WholesalerCommandResult<CounterOfferResult>> => {
      const nowIso = new Date().toISOString();
      const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current) => {
        const res = processCounterOfferForWholesaler(profile, current, payload, {
          nowIso,
          requesterOrigin,
          source,
        });
        return { nextState: res.state, result: res };
      });
      commitState(outcome.nextState, outcome.storageStatus);
      return outcome.result;
    },
    [profile, commitState],
  );

  const runReserve = useCallback(
    async (
      payload: unknown,
      source: 'local-workbench' | 'agent-action',
    ): Promise<WholesalerCommandResult<ReservationOutcomeValue>> => {
      const nowIso = new Date().toISOString();
      const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async (current) => {
        const res = await processReservationForWholesaler(profile, current, payload, {
          nowIso,
          source,
        });
        return { nextState: res.state, result: res };
      });
      commitState(outcome.nextState, outcome.storageStatus);
      return outcome.result;
    },
    [profile, commitState],
  );

  // Register live singleton consumed by site-actions.js without TS global redeclaration conflict
  useEffect(() => {
    const adapter: AdapterContract = {
      catalogIds: () => (stateRef.current ? stateRef.current.catalogue.map((s) => s.productId) : profile.catalogue.map((s) => s.productId)),
      getCatalogue: (args) => {
        const current = stateRef.current;
        if (!current) return { ok: false, reason: 'Supplier state is still loading.' };
        const catRaw = args?.category;
        const category =
          catRaw === 'FMCG' || catRaw === 'Hardware' || catRaw === 'Electrical' ? catRaw : 'ALL';
        return {
          ok: true,
          supplierId: profile.supplierId,
          businessName: profile.businessName,
          supplierOrigin: profile.supplierOrigin,
          stateVersion: versionRef.current,
          deliveryLabel: profile.deliveryLabel,
          reliabilityScore: profile.reliabilityScore,
          discountTiers: profile.discountTiers,
          summary: computeCatalogueSummary(current),
          items: filterCatalogue(current.catalogue, args?.search ?? '', category),
        };
      },
      checkAvailability: (args) => {
        const current = stateRef.current;
        if (!current) return { ok: false, reason: 'Supplier state is still loading.' };
        const byId = new Map(current.catalogue.map((s) => [s.productId, s]));
        const items = args.items.map((req) => {
          const sku = byId.get(req.productId);
          if (!sku) {
            return { productId: req.productId, requestedQty: req.quantity, availableQty: 0, status: 'not_carried' };
          }
          const stockStatus = getSkuStockStatus(sku.availableQuantity);
          const status = sku.availableQuantity >= req.quantity ? 'available' : sku.availableQuantity > 0 ? 'partial' : 'out_of_stock';
          return {
            productId: req.productId,
            name: sku.name,
            requestedQty: req.quantity,
            availableQty: sku.availableQuantity,
            shortfallQty: Math.max(0, req.quantity - sku.availableQuantity),
            stockStatus,
            status,
          };
        });
        return { ok: true, stateVersion: versionRef.current, allAvailable: items.every((i) => i.status === 'available'), items };
      },
      generateBulkQuote: async (args) => {
        const res = await runQuote(
          {
            requestId: `AGENT-${Date.now().toString(36).toUpperCase()}`,
            requesterOrigin: profile.supplierOrigin,
            lines: args.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          },
          'agent-action',
        );
        if (!res.ok) return { ok: false, reason: res.error };
        return { ok: true, stateVersion: versionRef.current, quote: res.value };
      },
      evaluateCounterOffer: async (args) => {
        let quoteId = args.quoteId;
        if (!quoteId && args.items && args.items.length > 0) {
          const q = await runQuote(
            {
              requestId: `AGENT-CO-${Date.now().toString(36).toUpperCase()}`,
              requesterOrigin: profile.supplierOrigin,
              lines: args.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            },
            'agent-action',
          );
          if (!q.ok) return { ok: false, reason: q.error };
          quoteId = q.value.quoteId;
        }
        if (!quoteId) return { ok: false, field: 'quoteId', reason: 'Provide quoteId or items[].' };
        const res = await runCounter(
          { quoteId, extraDiscountPercent: args.requestedDiscountPp, rationale: 'Agent negotiation request' },
          profile.supplierOrigin,
          'agent-action',
        );
        if (!res.ok) return { ok: false, reason: res.error };
        return { ok: true, stateVersion: versionRef.current, result: res.value };
      },
      checkReservation: (args) => {
        const current = stateRef.current;
        if (!current) return { ok: false, reason: 'Supplier state is still loading.' };
        const existing = lookupReceiptByIdempotencyKey(current, args.idempotencyKey);
        if (existing) {
          return { ok: true, summary: { replayed: true, orderId: existing.orderId, totalAmount: existing.totalAmount } };
        }
        if (!args.approvalConfirmed) {
          return { ok: false, field: 'approvalConfirmed', reason: 'Explicit approval is required before reservation.' };
        }
        if (args.expectedVersion !== versionRef.current) {
          return { ok: false, field: 'expectedVersion', reason: `Stale stateVersion ${args.expectedVersion}; current is ${versionRef.current}.` };
        }
        const quote = current.activeQuotesById[args.quoteId];
        if (!quote) return { ok: false, field: 'quoteId', reason: `Quote ${args.quoteId} not found.` };
        if (Date.parse(quote.expiresAt) <= Date.now()) {
          return { ok: false, field: 'quoteId', reason: `Quote ${args.quoteId} has expired.` };
        }
        return {
          ok: true,
          summary: {
            quoteId: quote.quoteId,
            supplierName: profile.businessName,
            finalTotal: quote.finalTotal,
            deliveryLabel: quote.deliveryLabel,
            availabilityStatus: quote.availabilityStatus,
          },
        };
      },
      reserveOrder: async (args) => {
        const check = adapter.checkReservation(args);
        if (!check.ok) return check;
        const res = await runReserve(
          {
            quoteId: args.quoteId,
            idempotencyKey: args.idempotencyKey,
            requesterOrigin: profile.supplierOrigin,
            humanApproved: args.approvalConfirmed,
            allowPartialFulfillment: false,
          },
          'agent-action',
        );
        if (!res.ok) return { ok: false, reason: res.error };
        return { ok: true, stateVersion: versionRef.current, ...res.value };
      },
      getOrderStatus: (args) => {
        const current = stateRef.current;
        if (!current) return { ok: false, reason: 'Supplier state is still loading.' };
        const receipt = args.orderId
          ? current.receiptsByOrderId[args.orderId] ?? null
          : args.idempotencyKey
            ? lookupReceiptByIdempotencyKey(current, args.idempotencyKey)
            : null;
        if (!receipt) return { ok: false, reason: 'No matching reservation receipt found on this origin.' };
        return { ok: true, receipt };
      },
    };

    Reflect.set(globalThis, '__DUKAAN_WHOLESALER_PAGE__', adapter);
    return () => {
      if (Reflect.get(globalThis, '__DUKAAN_WHOLESALER_PAGE__') === adapter) {
        Reflect.deleteProperty(globalThis, '__DUKAAN_WHOLESALER_PAGE__');
      }
    };
  }, [profile, runQuote, runCounter, runReserve]);

  const handleResetDemo = useCallback(async () => {
    const res = await resetWholesalerState(profile, new Date().toISOString());
    commitState(res.state, res.storageStatus);
  }, [profile, commitState]);

  const handleVerifyDigest = useCallback(async (receipt: OrderReceipt) => {
    return verifyReceiptIntegrity(receipt);
  }, []);

  if (!state) {
    return (
      <div className="d2d-ws-page" data-supplier={profile.supplierId}>
        <main className="d2d-container ws-sections">
          <div className="d2d-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <span className="d2d-skeleton" style={{ height: 28, width: '38%' }} />
            <span className="d2d-skeleton" style={{ height: 16, width: '62%' }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginTop: 8 }}>
              <span className="d2d-skeleton" style={{ height: 76 }} />
              <span className="d2d-skeleton" style={{ height: 76 }} />
              <span className="d2d-skeleton" style={{ height: 76 }} />
            </div>
          </div>
        </main>
      </div>
    );
  }

  const sortedQuotes = getSortedQuotes(state);
  const sortedReceipts = getSortedReceipts(state);

  return (
    <div className="d2d-ws-page" data-supplier={profile.supplierId}>
      <nav className="d2d-topbar" aria-label="Supplier navigation">
        <div className="d2d-container d2d-topbar-inner">
          <div className="d2d-brand-lockup">
            <span className="d2d-icon-badge">
              <Icon name={profile.supplierId === 'SUPPLIER_BETA' ? 'truck' : 'warehouse'} size={18} />
            </span>
            <div>
              <span className="d2d-brand-title">{profile.businessName}</span>
              <span className="d2d-brand-sub mono tabular">{descriptor.networkName} &middot; {profile.supplierOrigin}</span>
            </div>
          </div>

          <div className="d2d-nav-links">
            <a className="d2d-nav-pill" href="#catalogue">Catalogue</a>
            <a className="d2d-nav-pill" href="#workbench">Workbench</a>
            <a className="d2d-nav-pill" href="#orders">Orders</a>
            <a className="d2d-nav-pill" href="#assistant">Assistant</a>
            <a className="d2d-nav-pill" href={descriptor.manifestPath} target="_blank" rel="noreferrer">
              Manifest <Icon name="externalLink" size={12} />
            </a>
          </div>
        </div>
      </nav>

      <main className="d2d-container ws-sections">
        <SupplierHeader
          profile={profile}
          descriptor={descriptor}
          catalogueCount={state.catalogue.length}
          incomingRequestCount={state.incomingRequestCount}
          reservationCount={sortedReceipts.length}
          storageStatus={storageStatus}
          onResetDemo={handleResetDemo}
        />

        <ScrollReveal>
          <CatalogueTable catalogue={state.catalogue} discountTiers={profile.discountTiers} />
        </ScrollReveal>

        <ScrollReveal>
          <LocalActionWorkbench
            catalogue={state.catalogue}
            quotes={sortedQuotes}
            onGenerateQuote={(p) => runQuote(p, 'local-workbench')}
            onCounterOffer={(p, o) => runCounter(p, o, 'local-workbench')}
            onReserve={(p) => runReserve(p, 'local-workbench')}
          />
        </ScrollReveal>

        <ScrollReveal>
          <section id="orders" className="ws-audit-bento">
            <ReservedOrdersPanel receipts={sortedReceipts} onVerifyDigest={handleVerifyDigest} />
            <ActivityLogPanel entries={state.activityLog} />
          </section>
        </ScrollReveal>

        <footer className="ws-footer">
          <span>Dukaan-to-Dukaan &middot; Independent supplier node ({descriptor.shortBadge})</span>
          <span className="mono tabular">Demo local storage only &middot; Not globally synced across users</span>
        </footer>
      </main>
    </div>
  );
}