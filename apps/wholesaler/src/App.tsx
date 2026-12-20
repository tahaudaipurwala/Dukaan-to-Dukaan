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
