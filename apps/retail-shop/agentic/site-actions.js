// Local-only site actions for the Retail Kirana Hub.
// Loaded via agent-manifest.json -> actions.module.
// Only names listed in actions.agentTools become model tools (website_<name>).

function getPageAdapter() {
  const page = globalThis.__DUKAAN_RETAILER_PAGE__;
  if (!page) {
    throw new Error("Retail Kirana page state is not mounted yet. Reload and retry.");
  }
  return page;
}

function skuProperty() {
  const page = globalThis.__DUKAAN_RETAILER_PAGE__;
  const ids = page && typeof page.skuIds === "function" ? page.skuIds() : [];
  const base = {
    type: "string",
    minLength: 1,
    maxLength: 64,
    description: "Store SKU productId from website_get_store_state.",
  };
  return Array.isArray(ids) && ids.length > 0 ? { ...base, enum: ids } : base;
}

function safeJson(value) {
  return value === undefined ? { ok: false, reason: "Empty result from page handler." } : value;
}

class RetailerSiteActions {
  static registerActions(actions) {
    actions.register(RetailerSiteActions.getStoreStateAction());
    actions.register(RetailerSiteActions.updateInventoryStockAction());
    actions.register(RetailerSiteActions.computeRestockPlanAction());
    actions.register(RetailerSiteActions.recordSupplierQuoteAction());
    actions.register(RetailerSiteActions.compareSupplierQuotesAction());
    actions.register(RetailerSiteActions.approvePurchaseOrderAction());
    actions.register(RetailerSiteActions.getPurchaseOrderStatusAction());
  }

  static getStoreStateAction() {
    return {
      name: "get_store_state",
      description: "Read today's date, store inventory, reorder triggers, stateVersion, recorded quotes, PO approvals, and supplier page links. Call again in each turn that needs live state or partner links.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: () => safeJson(getPageAdapter().getStoreState()),
    };
  }

  static updateInventoryStockAction() {
    return {
      name: "update_inventory_stock",
      description: "Call only when the shopkeeper asks to update current stock counts in this demo. Returns updated stateVersion.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: {
          items: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["productId", "stock"],
              properties: {
                productId: skuProperty(),
                stock: { type: "integer", minimum: 0, maximum: 10000, description: "New on-hand quantity." },
              },
            },
          },
        },
      },
      execute: (args) => safeJson(getPageAdapter().updateInventoryStock(args)),
    };
  }

  static computeRestockPlanAction() {
    return {
      name: "compute_restock_plan",
      description: "Calculate low-stock reorder quantities deterministically and generate a short partner RFQ under 140 chars. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          productIds: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: skuProperty(),
          },
        },
      },
      execute: (args) => safeJson(getPageAdapter().computeRestockPlan(args ?? {})),
    };
  }

  static recordSupplierQuoteAction() {
    return {
      name: "record_supplier_quote",
      description: "Save a quotation returned by Wholesaler Alpha or Beta. Re-checks integer-paise arithmetic and completeness flags before saving; never invent quote fields.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "supplierId", "supplierName", "quoteId", "deliveryMode", "etaHours",
          "expiresAtIso", "isComplete", "subtotalPaise", "discountPaise",
          "deliveryFeePaise", "totalPaise", "lines",
        ],
        properties: {
          supplierId: { type: "string", enum: ["alpha", "beta"] },
          supplierName: { type: "string", minLength: 1, maxLength: 80 },
          quoteId: { type: "string", minLength: 1, maxLength: 80 },
          deliveryMode: { type: "string", enum: ["pickup", "delivery"] },
          etaHours: { type: "number", minimum: 0, maximum: 720 },
          expiresAtIso: { type: "string", minLength: 10, maxLength: 40 },
          isComplete: { type: "boolean" },
          subtotalPaise: { type: "integer", minimum: 0, maximum: 1000000000 },
          discountPaise: { type: "integer", minimum: 0, maximum: 1000000000 },
          deliveryFeePaise: { type: "integer", minimum: 0, maximum: 1000000000 },
          totalPaise: { type: "integer", minimum: 0, maximum: 1000000000 },
          discountPp: { type: "number", minimum: 0, maximum: 50 },
          notes: { type: "string", maxLength: 200 },
          lines: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["productId", "requestedQty", "quotedQty", "unitPricePaise", "lineTotalPaise", "status"],
              properties: {
                productId: { type: "string", minLength: 1, maxLength: 64 },
                requestedQty: { type: "integer", minimum: 1, maximum: 10000 },
                quotedQty: { type: "integer", minimum: 0, maximum: 10000 },
                unitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
                lineTotalPaise: { type: "integer", minimum: 0, maximum: 1000000000 },
                status: { type: "string", enum: ["available", "partial", "not_carried", "out_of_stock"] },
              },
            },
          },
        },
      },
      execute: (args) => safeJson(getPageAdapter().recordSupplierQuote(args)),
    };
  }

  static compareSupplierQuotesAction() {
    return {
      name: "compare_supplier_quotes",
      description: "Deterministically rank recorded quotes for balanced (lowest complete INR total) or urgent (fastest complete ETA). Incomplete quotes never beat complete quotes.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["mode"],
        properties: {
          mode: { type: "string", enum: ["balanced", "urgent"] },
          quoteIds: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: { type: "string", minLength: 1, maxLength: 80 },
          },
        },
      },
      execute: (args) => safeJson(getPageAdapter().compareSupplierQuotes(args)),
    };
  }

  static approvePurchaseOrderAction() {
    return {
      name: "approve_purchase_order",
      description: "Irreversibly record a human-approved local purchase order for one complete, unexpired quote. In the same turn, read website_get_store_state first for expectedVersion. Browser asks the visitor to confirm. Does not charge payment or reserve supplier stock remotely.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["quoteId", "expectedVersion", "idempotencyKey", "approvalConfirmed"],
        properties: {
          quoteId: { type: "string", minLength: 1, maxLength: 80 },
          expectedVersion: { type: "integer", minimum: 0 },
          idempotencyKey: { type: "string", minLength: 6, maxLength: 80 },
          approvalConfirmed: { type: "boolean" },
        },
      },
      execute: async (args) => safeJson(await getPageAdapter().approvePurchaseOrder(args)),
    };
  }

  static getPurchaseOrderStatusAction() {
    return {
      name: "get_purchase_order_status",
      description: "Look up an approved local PO record by idempotencyKey or orderApprovalId before retrying after an unknown outcome.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          idempotencyKey: { type: "string", minLength: 6, maxLength: 80 },
          orderApprovalId: { type: "string", minLength: 1, maxLength: 80 },
        },
      },
      execute: (args) => safeJson(getPageAdapter().getPurchaseOrderStatus(args ?? {})),
    };
  }
}

export const registerActions = RetailerSiteActions.registerActions;
