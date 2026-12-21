// apps/wholesaler/src/agent/wholesaler-page-adapter.ts
// Singleton on globalThis that site-actions.js calls. Wired once by App.tsx.

export interface WholesalerAgentPageAdapter {
  catalogIds: () => string[];
  getCatalogue: (args?: { category?: string; search?: string }) => unknown | Promise<unknown>;
  checkAvailability: (args: { items: Array<{ productId: string; quantity: number }> }) => unknown | Promise<unknown>;
  generateBulkQuote: (args: {
    items: Array<{ productId: string; quantity: number }>;
    deliveryMode?: 'pickup' | 'delivery';
    notes?: string;
  }) => unknown | Promise<unknown>;
  evaluateCounterOffer: (args: {
    quoteId?: string;
    items?: Array<{ productId: string; quantity: number }>;
    requestedDiscountPp: number;
    deliveryMode?: 'pickup' | 'delivery';
  }) => unknown | Promise<unknown>;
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
  }) => unknown | Promise<unknown>;
  getOrderStatus: (args: { idempotencyKey?: string; orderId?: string }) => unknown | Promise<unknown>;
}

declare global {
  // eslint-disable-next-line no-var
  var __DUKAAN_WHOLESALER_PAGE__: WholesalerAgentPageAdapter | undefined;
}

export function registerWholesalerPageAdapter(adapter: WholesalerAgentPageAdapter): () => void {
  globalThis.__DUKAAN_WHOLESALER_PAGE__ = adapter;
  return () => {
    if (globalThis.__DUKAAN_WHOLESALER_PAGE__ === adapter) {
      delete globalThis.__DUKAAN_WHOLESALER_PAGE__;
    }
  };
}
