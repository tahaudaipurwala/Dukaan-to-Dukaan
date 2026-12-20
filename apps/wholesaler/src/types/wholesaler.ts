import type { SupplierQuote, SupplierState } from '@dukaan/commerce-domain';

export type WholesalerActivityCategory =
  | 'quote'
  | 'counter_offer'
  | 'reservation'
  | 'system'
  | 'error';

export type WholesalerEventSource = 'local-workbench' | 'agent-action' | 'system';

export interface WholesalerActivityEntry {
  readonly id: string;
  readonly timestamp: string;
  readonly category: WholesalerActivityCategory;
  readonly source: WholesalerEventSource;
  readonly requesterOrigin: string | null;
  readonly summary: string;
  readonly detailJson: string;
}

export interface WholesalerPersistedRecord extends SupplierState {
  readonly schemaVersion: 1;
  readonly activeQuotesById: Readonly<Record<string, SupplierQuote>>;
  readonly activityLog: readonly WholesalerActivityEntry[];
  readonly incomingRequestCount: number;
  readonly updatedAt: string;
}

export type WholesalerCommandResult<T> =
  | {
      readonly ok: true;
      readonly value: T;
      readonly state: WholesalerPersistedRecord;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly state: WholesalerPersistedRecord;
    };

export interface WholesalerStorageStatus {
  readonly backend: 'indexeddb' | 'memory-fallback';
  readonly crossTabSync: boolean;
  readonly locksEnabled: boolean;
  readonly warning: string | null;
}
