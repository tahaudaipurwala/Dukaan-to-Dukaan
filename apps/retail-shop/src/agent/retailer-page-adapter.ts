import type { RankingMode, SupplierQuoteInput } from "../retailerService";

export interface RetailerAgentPageAdapter {
  skuIds: () => string[];
  getStoreState: () => unknown;
  updateInventoryStock: (args: { items: Array<{ productId: string; stock: number }> }) => unknown;
  computeRestockPlan: (args?: { productIds?: string[] }) => unknown;
  recordSupplierQuote: (args: SupplierQuoteInput) => unknown;
  compareSupplierQuotes: (args: { mode: RankingMode; quoteIds?: string[] }) => unknown;
  checkPurchaseOrderApproval: (args: {
    quoteId: string;
    expectedVersion: number;
    idempotencyKey: string;
    approvalConfirmed: boolean;
  }) => { ok: true; summary: Record<string, unknown> } | { ok: false; reason: string; field?: string };
  approvePurchaseOrder: (args: {
    quoteId: string;
    expectedVersion: number;
    idempotencyKey: string;
    approvalConfirmed: boolean;
  }) => Promise<unknown>;
  getPurchaseOrderStatus: (args: { idempotencyKey?: string; orderApprovalId?: string }) => unknown;
}

declare global {
  // eslint-disable-next-line no-var
  var __DUKAAN_RETAILER_PAGE__: RetailerAgentPageAdapter | undefined;
}

export function registerRetailerPageAdapter(adapter: RetailerAgentPageAdapter): () => void {
  globalThis.__DUKAAN_RETAILER_PAGE__ = adapter;
  return () => {
    if (globalThis.__DUKAAN_RETAILER_PAGE__ === adapter) {
      delete globalThis.__DUKAAN_RETAILER_PAGE__;
    }
  };
}
