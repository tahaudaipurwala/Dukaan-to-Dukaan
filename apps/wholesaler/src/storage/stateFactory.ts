import type { SupplierProfile } from '@dukaan/commerce-domain';
import type {
  WholesalerActivityCategory,
  WholesalerActivityEntry,
  WholesalerEventSource,
  WholesalerPersistedRecord,
} from '../types/wholesaler.js';

export const MAX_ACTIVITY_ENTRIES = 100;

export function createShortId(prefix: string): string {
  const raw =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()
      : `${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9999)
          .toString()
          .padStart(4, '0')}`;
  return `${prefix}-${raw}`;
}

export function createActivityEntry(params: {
  readonly id: string;
  readonly timestamp: string;
  readonly category: WholesalerActivityCategory;
  readonly source: WholesalerEventSource;
  readonly requesterOrigin: string | null;
  readonly summary: string;
  readonly detail: unknown;
}): WholesalerActivityEntry {
  return {
    id: params.id,
    timestamp: params.timestamp,
    category: params.category,
    source: params.source,
    requesterOrigin: params.requesterOrigin,
    summary: params.summary,
    detailJson: JSON.stringify(params.detail, null, 2),
  };
}

export function appendActivity(
  existing: readonly WholesalerActivityEntry[],
  entry: WholesalerActivityEntry,
): readonly WholesalerActivityEntry[] {
  return [entry, ...existing].slice(0, MAX_ACTIVITY_ENTRIES);
}

/** Clean initial demo state — zero synthetic incoming requests or fake receipts. */
export function createSeedState(
  profile: SupplierProfile,
  nowIso: string,
): WholesalerPersistedRecord {
  return {
    schemaVersion: 1,
    supplierId: profile.supplierId,
    catalogue: profile.catalogue.map((sku) => ({ ...sku })),
    receiptsByOrderId: {},
    orderIdByIdempotencyKey: {},
    activeQuotesById: {},
    activityLog: [],
    incomingRequestCount: 0,
    updatedAt: nowIso,
  };
}
