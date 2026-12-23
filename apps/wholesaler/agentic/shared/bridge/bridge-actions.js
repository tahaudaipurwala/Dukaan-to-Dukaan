// Cross-origin actions shared with partner agent sites via bridge/action-bridge.html.
// Read actions run in a hidden frame; reserve_order opens write-window.js on this supplier origin.
import {
  getCatalogIds,
  readCatalogue,
  checkAvailability,
  previewBulkQuote,
  previewCounterOffer,
} from "../bridge-core.js";
import { WriteWindow } from "./write-window.js";

class WholesalerBridgeActions {
  static CALLERS = ["https://d2d-kirana-hub.netlify.app"];

  static skuProperty() {
    const ids = getCatalogIds();
    const base = {
      type: "string",
      minLength: 1,
      maxLength: 64,
      description: "Supplier productId from website_get_catalogue.",
    };
    return ids.length > 0 ? { ...base, enum: ids } : base;
  }

  static registerActions(actions) {
    actions.register(WholesalerBridgeActions.getCatalogueAction());
    actions.register(WholesalerBridgeActions.checkAvailabilityAction());
    actions.register(WholesalerBridgeActions.generateBulkQuoteAction());
    actions.register(WholesalerBridgeActions.evaluateCounterOfferAction());
    actions.register(WholesalerBridgeActions.reserveOrderAction());
  }

  static getCatalogueAction() {
    return {
      name: "get_catalogue",
      description: "Read this supplier's catalogue, unit prices, bulk discount tiers, stock counts, and dispatch terms. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: WholesalerBridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: { type: "string", enum: ["FMCG", "Hardware", "Electrical"] },
          search: { type: "string", maxLength: 80 }
        }
      },
      execute: (args) => readCatalogue(args ?? {}),
    };
  }

  static checkAvailabilityAction() {
    return {
      name: "check_availability",
      description: "Check stock availability for one or more SKUs. Flags available, partial shortfall, or not_carried. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: WholesalerBridgeActions.CALLERS,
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
                productId: WholesalerBridgeActions.skuProperty(),
                quantity: { type: "integer", minimum: 1, maximum: 10000 }
              }
            }
          }
        }
      },
      execute: (args) => checkAvailability(args),
    };
  }

  static generateBulkQuoteAction() {
    return {
      name: "generate_bulk_quote",
      description: "Compute a deterministic bulk quotation using integer-paise pricing and tier discounts. Pure calculation; locks no stock and stores no personal data.",
      effect: "read",
      availability: "bridge",
      callerOrigins: WholesalerBridgeActions.CALLERS,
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
                productId: WholesalerBridgeActions.skuProperty(),
                quantity: { type: "integer", minimum: 1, maximum: 10000 }
              }
            }
          },
          deliveryMode: { type: "string", enum: ["pickup", "delivery"] },
          notes: { type: "string", maxLength: 200 }
        }
      },
      execute: (args) => previewBulkQuote(args),
    };
  }

  static evaluateCounterOfferAction() {
    return {
      name: "evaluate_counter_offer",
      description: "Evaluate a 1-5 pp extra discount counter-offer against margin floors and quote rules using items[]. Changes nothing and locks no stock.",
      effect: "read",
      availability: "bridge",
      callerOrigins: WholesalerBridgeActions.CALLERS,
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
                productId: WholesalerBridgeActions.skuProperty(),
                quantity: { type: "integer", minimum: 1, maximum: 10000 }
              }
            }
          },
          requestedDiscountPp: { type: "number", minimum: 1, maximum: 5 },
          deliveryMode: { type: "string", enum: ["pickup", "delivery"] }
        }
      },
      execute: (args) => previewCounterOffer(args),
    };
  }

  static reserveOrderAction() {
    return WriteWindow.definition(WholesalerBridgeActions.CALLERS);
  }
}

export const registerActions = WholesalerBridgeActions.registerActions;