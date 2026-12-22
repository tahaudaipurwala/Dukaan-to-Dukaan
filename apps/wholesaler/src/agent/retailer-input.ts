import type { SupplierQuote } from "@dukaan/commerce-domain";

export interface RetailerInputLine {
  readonly productId: string;
  readonly requestedQty: number;
  readonly quotedQty: number;
  readonly unitPricePaise: number;
  readonly lineTotalPaise: number;
  readonly status: "available" | "partial" | "not_carried";
}

export interface RetailerInput {
  readonly supplierId: "alpha" | "beta";
  readonly supplierName: string;
  readonly quoteId: string;
  readonly deliveryMode: "pickup" | "delivery";
  readonly etaHours: number;
  readonly expiresAtIso: string;
  readonly isComplete: boolean;
  readonly subtotalPaise: number;
  readonly discountPaise: number;
  readonly deliveryFeePaise: number;
  readonly totalPaise: number;
  readonly lines: readonly RetailerInputLine[];
}

/**
 * Convert the wholesaler's SupplierQuote (rupees + wholesale field names) into the
 * Retailer's record_supplier_quote input shape (integer paise + retailer field names).
 *
 * Retailer invariant: sum(lineTotalPaise) === subtotalPaise,
 *   and subtotalPaise - discountPaise + deliveryFeePaise === totalPaise.
 * All wholesaler quotes have deliveryFeePaise = 0 (no separate delivery fee in v1).
 */
export function toRetailerInput(
  quote: SupplierQuote,
  deliveryMode: "pickup" | "delivery",
): RetailerInput {
  const paise = (rupees: number) => Math.round(rupees * 100);

  const lines: RetailerInputLine[] = quote.lines.map((line) => {
    const status: RetailerInputLine["status"] =
      line.status === "available"
        ? "available"
        : line.status === "insufficient"
          ? "partial"
          : "not_carried";
    return {
      productId: line.productId,
      requestedQty: line.requestedQuantity,
      quotedQty: line.fulfillableQuantity,
      unitPricePaise: paise(line.listUnitPrice),
      lineTotalPaise: paise(line.lineListSubtotal),
      status,
    };
  });

  return {
    supplierId: quote.supplierId === "SUPPLIER_ALPHA" ? "alpha" : "beta",
    supplierName: quote.supplierName,
    quoteId: quote.quoteId,
    deliveryMode,
    etaHours: quote.deliveryHours,
    expiresAtIso: quote.expiresAt,
    isComplete: quote.availabilityStatus === "complete",
    subtotalPaise: paise(quote.listSubtotal),
    discountPaise: paise(quote.discountAmount),
    deliveryFeePaise: 0,
    totalPaise: paise(quote.finalTotal),
    lines,
  };
}