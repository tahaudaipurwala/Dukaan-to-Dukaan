// Local-only site actions for the Wholesaler agentified bundle.
// Loaded via agent-manifest.json -> actions.module.
// Only names listed in actions.agentTools become model tools (website_<name>).

function getPageAdapter() {
  const page = globalThis.__DUKAAN_WHOLESALER_PAGE__;
  if (!page) {
    throw new Error("Wholesaler page state is not mounted yet. Reload the page and retry.");
  }
  return page;
}

function getSkuEnumProperty() {
  const page = globalThis.__DUKAAN_WHOLESALER_PAGE__;
  const base = {
    type: "string",
    minLength: 1,
    maxLength: 64,
    description: "Supplier productId from website_get_catalogue.",
  };
  const ids = page && typeof page.catalogIds === "function" ? page.catalogIds() : [];
  return Array.isArray(ids) && ids.length > 0 ? { ...base, enum: ids } : base;
}

function safeJson(value) {
  return value === undefined ? { ok: false, reason: "Empty result from page handler." } : value;
}

class WholesalerSiteActions {
  static registerActions(actions) {
    actions.register(WholesalerSiteActions.getCatalogueAction());
    actions.register(WholesalerSiteActions.checkAvailabilityAction());
    actions.register(WholesalerSiteActions.generateBulkQuoteAction());
    actions.register(WholesalerSiteActions.evaluateCounterOfferAction());
    actions.register(WholesalerSiteActions.reserveOrderAction());
    actions.register(WholesalerSiteActions.getOrderStatusAction());
  }

  static getCatalogueAction() {
    return {
      name: "get_catalogue",
      description: "Read this supplier's catalogue, unit prices, bulk discount tiers, live demo stock counts, dispatch policy, current timestamp, and state version. Call before answering product, price, stock, or quote questions, and again in each turn that needs live stock or version.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: { type: "string", enum: ["FMCG", "Hardware", "Electrical"], description: "Optional category filter." },
          search: { type: "string", maxLength: 80, description: "Optional keyword filter by SKU or product name." }
        }
      },
      execute: async (args) => safeJson(await getPageAdapter().getCatalogue(args ?? {})),
    };
  }

  static checkAvailabilityAction() {
    return {
      name: "check_availability",
      description: "Check live stock availability for one or more SKUs without changing page state. Flags available, partial shortfall, or not_carried items.",
      effect: "read",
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
              required: ["productId", "quantity"],
              properties: {
                productId: getSkuEnumProperty(),
                quantity: { type: "integer", minimum: 1, maximum: 10000 }
              }
            }
          }
        }
      },
      execute: async (args) => safeJson(await getPageAdapter().checkAvailability(args)),
    };
  }

  static generateBulkQuoteAction() {
    return {
      name: "generate_bulk_quote",
      description: "Call only when the buyer asks for a quotation. Computes a bulk quote using integer-paise pricing and tier discounts, and saves it as a draft quote (no stock locked). Returns quoteId, totals, expiry, partial/missing flags, and updated state version.",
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
              required: ["productId", "quantity"],
              properties: {
                productId: getSkuEnumProperty(),
                quantity: { type: "integer", minimum: 1, maximum: 10000 }
              }
            }
          },
          deliveryMode: { type: "string", enum: ["pickup", "delivery"] },
          notes: { type: "string", maxLength: 200 }
        }
      },
      execute: async (args) => safeJson(await getPageAdapter().generateBulkQuote(args)),
    };
  }

  static evaluateCounterOfferAction() {
    return {
      name: "evaluate_counter_offer",
      description: "Call only when the buyer asks to negotiate an extra discount. Evaluates 1–5 percentage points (pp) extra discount against margin floors, quote expiry, completeness, and the 1-round limit. Never locks stock.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["requestedDiscountPp"],
        properties: {
          quoteId: { type: "string", minLength: 1, maxLength: 80 },
          items: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["productId", "quantity"],
              properties: {
                productId: getSkuEnumProperty(),
                quantity: { type: "integer", minimum: 1, maximum: 10000 }
              }
            }
          },
          requestedDiscountPp: { type: "number", minimum: 1, maximum: 5 },
          deliveryMode: { type: "string", enum: ["pickup", "delivery"] }
        }
      },
      execute: async (args) => safeJson(await getPageAdapter().evaluateCounterOffer(args)),
    };
  }

  static reserveOrderAction() {
    return {
      name: "reserve_order",
      description: "Irreversibly reserves stock and issues a demo purchase-order receipt for an active, complete, unexpired quote. In the same turn, read website_get_catalogue first for the latest expectedVersion. Browser asks the visitor to confirm before running. Always supply a stable idempotencyKey to prevent duplicate orders.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["quoteId", "expectedVersion", "idempotencyKey", "approvalConfirmed"],
        properties: {
          quoteId: { type: "string", minLength: 1, maxLength: 80 },
          expectedVersion: { type: "integer", minimum: 0 },
          idempotencyKey: { type: "string", minLength: 6, maxLength: 80 },
          approvalConfirmed: { type: "boolean" }
        }
      },
      execute: async (args) => safeJson(await getPageAdapter().reserveOrder(args)),
    };
  }

  static getOrderStatusAction() {
    return {
      name: "get_order_status",
      description: "Look up a demo reservation receipt in this tab by idempotencyKey or orderId. Call this after an unknown outcome before retrying a reservation.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          idempotencyKey: { type: "string", minLength: 6, maxLength: 80 },
          orderId: { type: "string", minLength: 1, maxLength: 80 }
        }
      },
      execute: async (args) => safeJson(await getPageAdapter().getOrderStatus(args ?? {})),
    };
  }
}

export const registerActions = WholesalerSiteActions.registerActions;
