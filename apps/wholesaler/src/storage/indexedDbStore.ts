import type { SupplierProfile, SupplierProfileId } from '@dukaan/commerce-domain';
import type { WholesalerPersistedRecord, WholesalerStorageStatus } from '../types/wholesaler.js';
import { createSeedState } from './stateFactory.js';

const STORE_NAME = 'wholesaler_state';
const RECORD_KEY = 'current';
const DB_VERSION = 1;

const memoryFallback = new Map<SupplierProfileId, WholesalerPersistedRecord>();

function dbNameFor(supplierId: SupplierProfileId): string {
  return `dukaan_wholesaler_${supplierId}`;
}

function channelNameFor(supplierId: SupplierProfileId): string {
  return `dukaan-wholesaler-sync-${supplierId}`;
}

function lockNameFor(supplierId: SupplierProfileId): string {
  return `dukaan-wholesaler-lock-${supplierId}`;
}

function hasLocksApi(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'locks' in navigator &&
    typeof navigator.locks?.request === 'function'
  );
}

function hasBroadcastChannel(): boolean {
  return typeof BroadcastChannel !== 'undefined';
}

function openDatabase(supplierId: SupplierProfileId): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB API is unavailable in this browser context.'));
      return;
    }
    const req = indexedDB.open(dbNameFor(supplierId), DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function idbGet(db: IDBDatabase): Promise<WholesalerPersistedRecord | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(RECORD_KEY);
    req.onsuccess = () => resolve(req.result as WholesalerPersistedRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed.'));
  });
}

function idbPut(db: IDBDatabase, record: WholesalerPersistedRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record, RECORD_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('IndexedDB write failed.'));
  });
}

function isValidPersistedRecord(
  candidate: unknown,
  supplierId: SupplierProfileId,
): candidate is WholesalerPersistedRecord {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }
  const rec = candidate as Partial<WholesalerPersistedRecord>;
  return (
    rec.schemaVersion === 1 &&
    rec.supplierId === supplierId &&
    Array.isArray(rec.catalogue) &&
    Array.isArray(rec.activityLog) &&
    typeof rec.receiptsByOrderId === 'object' &&
    rec.receiptsByOrderId !== null
  );
}

function notifySiblingTabs(supplierId: SupplierProfileId): void {
  if (!hasBroadcastChannel()) {
    return;
  }
  const channel = new BroadcastChannel(channelNameFor(supplierId));
  channel.postMessage({ type: 'state_updated', supplierId, timestamp: Date.now() });
  channel.close();
}

async function withSupplierLock<T>(supplierId: SupplierProfileId, fn: () => Promise<T>): Promise<T> {
  if (hasLocksApi()) {
    return navigator.locks.request(lockNameFor(supplierId), () => fn());
  }
  return fn();
}

export async function loadWholesalerState(
  profile: SupplierProfile,
  nowIso: string,
): Promise<{
  readonly state: WholesalerPersistedRecord;
  readonly storageStatus: WholesalerStorageStatus;
}> {
  const crossTabSync = hasBroadcastChannel();
  const locksEnabled = hasLocksApi();

  try {
    const db = await openDatabase(profile.supplierId);
    try {
      const stored = await idbGet(db);
      if (isValidPersistedRecord(stored, profile.supplierId)) {
        return {
          state: stored,
          storageStatus: { backend: 'indexeddb', crossTabSync, locksEnabled, warning: null },
        };
      }
      const seeded = createSeedState(profile, nowIso);
      await idbPut(db, seeded);
      return {
        state: seeded,
        storageStatus: { backend: 'indexeddb', crossTabSync, locksEnabled, warning: null },
      };
    } finally {
      db.close();
    }
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : 'Unknown storage error';
    const existing = memoryFallback.get(profile.supplierId) ?? createSeedState(profile, nowIso);
    memoryFallback.set(profile.supplierId, existing);
    return {
      state: existing,
      storageStatus: {
        backend: 'memory-fallback',
        crossTabSync,
        locksEnabled,
        warning: `IndexedDB unavailable (${reason}). Using volatile in-memory state; changes reset on reload.`,
      },
    };
  }
}

export async function mutateWholesalerStateAtomic<T>(
  profile: SupplierProfile,
  nowIso: string,
  updater: (
    current: WholesalerPersistedRecord,
  ) => Promise<{ readonly nextState: WholesalerPersistedRecord; readonly result: T }>,
): Promise<{
  readonly nextState: WholesalerPersistedRecord;
  readonly result: T;
  readonly storageStatus: WholesalerStorageStatus;
}> {
  const crossTabSync = hasBroadcastChannel();
  const locksEnabled = hasLocksApi();

  return withSupplierLock(profile.supplierId, async () => {
    try {
      const db = await openDatabase(profile.supplierId);
      try {
        const stored = await idbGet(db);
        const current = isValidPersistedRecord(stored, profile.supplierId)
          ? stored
          : createSeedState(profile, nowIso);
        const { nextState, result } = await updater(current);
        await idbPut(db, nextState);
        notifySiblingTabs(profile.supplierId);
        return {
          nextState,
          result,
          storageStatus: { backend: 'indexeddb', crossTabSync, locksEnabled, warning: null },
        };
      } finally {
        db.close();
      }
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : 'Unknown storage error';
      const current = memoryFallback.get(profile.supplierId) ?? createSeedState(profile, nowIso);
      const { nextState, result } = await updater(current);
      memoryFallback.set(profile.supplierId, nextState);
      return {
        nextState,
        result,
        storageStatus: {
          backend: 'memory-fallback',
          crossTabSync,
          locksEnabled,
          warning: `IndexedDB write unavailable (${reason}). Running in volatile memory mode.`,
        },
      };
    }
  });
}

export async function resetWholesalerState(
  profile: SupplierProfile,
  nowIso: string,
): Promise<{
  readonly state: WholesalerPersistedRecord;
  readonly storageStatus: WholesalerStorageStatus;
}> {
  const outcome = await mutateWholesalerStateAtomic(profile, nowIso, async () => {
    const seeded = createSeedState(profile, nowIso);
    return { nextState: seeded, result: undefined };
  });
  return {
    state: outcome.nextState,
    storageStatus: outcome.storageStatus,
  };
}

/**
 * Same-origin tab sync only. BroadcastChannel never crosses origins
 * (e.g. :4174 never broadcasts to :4175 or :4173).
 */
export function subscribeCrossTabSync(
  supplierId: SupplierProfileId,
  onExternalUpdate: () => void,
): () => void {
  if (!hasBroadcastChannel()) {
    return () => {};
  }
  const channel = new BroadcastChannel(channelNameFor(supplierId));
  channel.onmessage = (event: MessageEvent) => {
    if (event.data && typeof event.data === 'object' && event.data.type === 'state_updated') {
      onExternalUpdate();
    }
  };
  return () => {
    channel.close();
  };
}
