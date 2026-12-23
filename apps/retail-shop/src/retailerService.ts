export type SupplierId = "alpha" | "beta";
export type DeliveryMode = "pickup" | "delivery";
export type RankingMode = "balanced" | "urgent";
export type QuoteLineStatus = "available" | "partial" | "not_carried" | "out_of_stock";

export interface InventorySku {
  productId: string;
  name: string;
  unit: string;
  stock: number;
  threshold: number;
  preferredReorderQty: number;
}

export interface QuoteLineInput {
  productId: string;
  requestedQty: number;
  quotedQty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  status: QuoteLineStatus;
}

export interface SupplierQuoteInput {
  supplierId: SupplierId;
  supplierName: string;
  quoteId: string;
  deliveryMode: DeliveryMode;
  etaHours: number;
  expiresAtIso: string;
  isComplete: boolean;
  subtotalPaise: number;
  discountPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  discountPp?: number;
  notes?: string;
  lines: QuoteLineInput[];
}

export interface RecordedQuote extends SupplierQuoteInput {
  recordedAtIso: string;
  integrityValid: boolean;
  integrityErrors: string[];
  effectiveComplete: boolean;
  totalFormatted: string;
}

export interface PurchaseOrderApproval {
  orderApprovalId: string;
  idempotencyKey: string;
  quoteId: string;
  supplierId: SupplierId;
  supplierName: string;
  supplierPageUrl: string;
  deliveryMode: DeliveryMode;
  etaHours: number;
  totalPaise: number;
  totalFormatted: string;
  quoteDigestSha256: string;
  approvedAtIso: string;
  status: "approved_locally_pending_supplier_reservation";
}

export interface RetailerState {
  storeName: string;
  location: string;
  stateVersion: number;
  inventory: InventorySku[];
  quotesById: Record<string, RecordedQuote>;
  approvalsByOrderId: Record<string, PurchaseOrderApproval>;
  approvalIdByIdempotencyKey: Record<string, string>;
}

export const SUPPLIER_DIRECTORY = [
  {
    id: "alpha" as const,
    name: "Wholesaler Alpha",
    pageUrl: "https://d2d-wholesaler-alpha.netlify.app/",
    networkUrl: "https://d2d-wholesaler-alpha.netlify.app/wholesaler_alpha",
  },
  {
    id: "beta" as const,
    name: "Wholesaler Beta",
    pageUrl: "https://d2d-wholesaler-beta.netlify.app/",
    networkUrl: "https://d2d-wholesaler-beta.netlify.app/wholesaler_beta",
  },
];

export function formatInrFromPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.trunc(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${sign}₹${rupees.toLocaleString("en-IN")}.${rem}`;
}

export function formatClockSnapshot(now: Date = new Date()): {
  iso: string;
  date: string;
  readableDate: string;
} {
  const iso = now.toISOString();
  const date = iso.slice(0, 10);
  const readableDate = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);
  return { iso, date, readableDate };
}

export function computeReorderQuantity(sku: InventorySku): number {
  if (sku.stock > sku.threshold) return 0;
  return Math.max(sku.preferredReorderQty, 2 * sku.threshold - sku.stock);
}

/**
 * Seed inventory aligned with @dukaan/test-fixtures DEMO_RETAIL_INVENTORY
 * and Phase 4 wholesaler catalogue SKUs (SKU-OIL-1L, SKU-RICE-5KG, SKU-CEM-50KG, ...).
 * First three are low-stock by design; the rest are at-or-above threshold.
 */
export function createInitialRetailerState(): RetailerState {
  return {
    storeName: "Ma Tara Kirana & Provision Store",
    location: "Newtown, Kolkata",
    stateVersion: 1,
    inventory: [
      { productId: "SKU-OIL-1L", name: "Sunflower Cooking Oil (1L Pouch)", unit: "litre", stock: 12, threshold: 20, preferredReorderQty: 30 },
      { productId: "SKU-RICE-5KG", name: "Basmati Rice (5kg Bag)", unit: "bag", stock: 8, threshold: 12, preferredReorderQty: 20 },
      { productId: "SKU-CEM-50KG", name: "OPC 53 Grade Cement (50kg Bag)", unit: "bag", stock: 10, threshold: 12, preferredReorderQty: 30 },
      { productId: "SKU-ATTA-10KG", name: "Whole Wheat Atta (10kg Bag)", unit: "bag", stock: 15, threshold: 10, preferredReorderQty: 16 },
      { productId: "SKU-SUGAR-1KG", name: "Refined Sugar (1kg Pack)", unit: "kg", stock: 40, threshold: 25, preferredReorderQty: 50 },
      { productId: "SKU-TEA-500G", name: "Assam CTC Tea (500g Pack)", unit: "pack", stock: 18, threshold: 10, preferredReorderQty: 20 },
      { productId: "SKU-DET-1KG", name: "Detergent Powder (1kg Pack)", unit: "pack", stock: 22, threshold: 15, preferredReorderQty: 25 },
      { productId: "SKU-PVC-ELB", name: "PVC 90-Degree Elbow (25mm)", unit: "piece", stock: 45, threshold: 25, preferredReorderQty: 50 },
      { productId: "SKU-SW-16A", name: "Modular 16A Power Switch", unit: "piece", stock: 30, threshold: 15, preferredReorderQty: 30 },
      { productId: "SKU-BOLT-M8", name: "Galvanised Hex Bolt Set (M8, 100-pack)", unit: "box", stock: 14, threshold: 10, preferredReorderQty: 15 },
    ],
    quotesById: {},
    approvalsByOrderId: {},
    approvalIdByIdempotencyKey: {},
  };
}

export function getStoreStateView(state: RetailerState, now: Date = new Date()) {
  const inventory = state.inventory.map((sku) => ({
    ...sku,
    needsReorder: sku.stock <= sku.threshold,
    suggestedReorderQty: computeReorderQuantity(sku),
  }));
  return {
    storeName: state.storeName,
    location: state.location,
    today: formatClockSnapshot(now),
    stateVersion: state.stateVersion,
    suppliers: SUPPLIER_DIRECTORY.map((s) => ({ ...s })),
    inventory,
    recordedQuotes: Object.values(state.quotesById).map((q) => ({ ...q })),
    purchaseOrderApprovals: Object.values(state.approvalsByOrderId).map((a) => ({ ...a })),
    policyNotes: [
      "No real payments (UPI, cards, bank transfers) or GST e-invoices are issued here.",
      "Supplier bridge calls are read/quote previews; final stock reservation completes on the winning supplier's own page.",
      "Requests sent to partner suppliers are kept under 140 characters and exclude personal details.",
    ],
  };
}

export function updateInventoryStock(
  state: RetailerState,
  updates: Array<{ productId: string; stock: number }>
):
  | { ok: true; nextState: RetailerState; stateVersion: number; updated: InventorySku[] }
  | { ok: false; reason: string; field: string } {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { ok: false, field: "items", reason: "Provide at least one SKU stock update." };
  }
  const byId = new Map(state.inventory.map((s) => [s.productId, s]));
  for (const u of updates) {
    if (!byId.has(u.productId)) {
      return { ok: false, field: "items", reason: `Unknown store SKU: ${u.productId}.` };
    }
    if (!Number.isInteger(u.stock) || u.stock < 0 || u.stock > 10000) {
      return { ok: false, field: "stock", reason: `Stock for ${u.productId} must be an integer between 0 and 10000.` };
    }
  }
  const patch = new Map(updates.map((u) => [u.productId, u.stock]));
  const nextInventory = state.inventory.map((sku) =>
    patch.has(sku.productId) ? { ...sku, stock: patch.get(sku.productId)! } : sku
  );
  const nextVersion = state.stateVersion + 1;
  return {
    ok: true,
    nextState: { ...state, stateVersion: nextVersion, inventory: nextInventory },
    stateVersion: nextVersion,
    updated: nextInventory.filter((s) => patch.has(s.productId)),
  };
}

export function buildRestockPlan(state: RetailerState, includeIds?: string[]) {
  const allow = includeIds && includeIds.length > 0 ? new Set(includeIds) : null;
  const planLines = state.inventory
    .filter((sku) => (allow ? allow.has(sku.productId) : sku.stock <= sku.threshold))
    .map((sku) => ({
      productId: sku.productId,
      name: sku.name,
      currentStock: sku.stock,
      threshold: sku.threshold,
      reorderQty: computeReorderQuantity(sku),
    }))
    .filter((line) => line.reorderQty > 0);

  const summaryParts = planLines.map((l) => `${l.productId} ${l.reorderQty}`);
  const draftRfq = `Bulk delivery quote for ${summaryParts.join(", ")}. Share total INR, partial stock, ETA, expiry.`;
  return {
    ok: true,
    stateVersion: state.stateVersion,
    lineCount: planLines.length,
    lines: planLines,
    suggestedPartnerRequest: draftRfq.slice(0, 138),
    note: "Partner consent cards display the first 140 characters; keep outbound requests concise and non-personal.",
  };
}

function validateQuoteIntegrity(input: SupplierQuoteInput): {
  valid: boolean;
  errors: string[];
  effectiveComplete: boolean;
} {
  const errors: string[] = [];
  if (!Number.isInteger(input.subtotalPaise) || input.subtotalPaise < 0) {
    errors.push("subtotalPaise must be a non-negative integer.");
  }
  if (!Number.isInteger(input.discountPaise) || input.discountPaise < 0 || input.discountPaise > input.subtotalPaise) {
    errors.push("discountPaise must be an integer between 0 and subtotalPaise.");
  }
  if (!Number.isInteger(input.deliveryFeePaise) || input.deliveryFeePaise < 0) {
    errors.push("deliveryFeePaise must be a non-negative integer.");
  }
  if (!Number.isInteger(input.totalPaise) || input.totalPaise < 0) {
    errors.push("totalPaise must be a non-negative integer.");
  }
  if (Number.isNaN(Date.parse(input.expiresAtIso))) {
    errors.push("expiresAtIso must be a valid ISO timestamp.");
  }
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    errors.push("lines must contain at least one SKU line.");
  }

  let linesSum = 0;
  let allAvailableFull = true;
  for (const line of input.lines) {
    if (!Number.isInteger(line.lineTotalPaise) || line.lineTotalPaise < 0) {
      errors.push(`Invalid lineTotalPaise for ${line.productId}.`);
    }
    if (!Number.isInteger(line.quotedQty) || line.quotedQty < 0 || line.quotedQty > line.requestedQty) {
      errors.push(`Invalid quotedQty for ${line.productId}.`);
    }
    linesSum += line.lineTotalPaise;
    if (line.status !== "available" || line.quotedQty < line.requestedQty) {
      allAvailableFull = false;
    }
  }

  if (linesSum !== input.subtotalPaise) {
    errors.push(`Line totals sum (${linesSum}) does not match subtotalPaise (${input.subtotalPaise}).`);
  }
  const expectedTotal = input.subtotalPaise - input.discountPaise + input.deliveryFeePaise;
  if (expectedTotal !== input.totalPaise) {
    errors.push(`Expected totalPaise ${expectedTotal} (subtotal - discount + delivery), received ${input.totalPaise}.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    effectiveComplete: Boolean(input.isComplete && allAvailableFull),
  };
}

export function recordSupplierQuote(
  state: RetailerState,
  input: SupplierQuoteInput,
  now: Date = new Date()
):
  | { ok: true; nextState: RetailerState; stateVersion: number; quote: RecordedQuote }
  | { ok: false; reason: string; field: string } {
  const integrity = validateQuoteIntegrity(input);
  if (!integrity.valid) {
    return {
      ok: false,
      field: "totalPaise",
      reason: `Quote rejected by paise integrity check: ${integrity.errors.join(" ")}`,
    };
  }
  const recorded: RecordedQuote = {
    ...input,
    lines: input.lines.map((l) => ({ ...l })),
    recordedAtIso: now.toISOString(),
    integrityValid: true,
    integrityErrors: [],
    effectiveComplete: integrity.effectiveComplete,
    totalFormatted: formatInrFromPaise(input.totalPaise),
  };
  const nextVersion = state.stateVersion + 1;
  return {
    ok: true,
    stateVersion: nextVersion,
    quote: recorded,
    nextState: {
      ...state,
      stateVersion: nextVersion,
      quotesById: {
        ...state.quotesById,
        [recorded.quoteId]: recorded,
      },
    },
  };
}

export function compareSupplierQuotes(
  state: RetailerState,
  mode: RankingMode,
  quoteIds?: string[],
  now: Date = new Date()
) {
  const nowMs = now.getTime();
  const filterSet = quoteIds && quoteIds.length > 0 ? new Set(quoteIds) : null;
  const all = Object.values(state.quotesById).filter((q) => (filterSet ? filterSet.has(q.quoteId) : true));

  const excluded: Array<{ quoteId: string; supplierName: string; reason: string }> = [];
  const eligible: RecordedQuote[] = [];

  for (const q of all) {
    if (!q.integrityValid) {
      excluded.push({ quoteId: q.quoteId, supplierName: q.supplierName, reason: "integrity_check_failed" });
    } else if (Date.parse(q.expiresAtIso) <= nowMs) {
      excluded.push({ quoteId: q.quoteId, supplierName: q.supplierName, reason: "quote_expired" });
    } else {
      eligible.push(q);
    }
  }

  const sortFn = (a: RecordedQuote, b: RecordedQuote) => {
    if (a.effectiveComplete !== b.effectiveComplete) {
      return a.effectiveComplete ? -1 : 1;
    }
    if (mode === "urgent") {
      if (a.etaHours !== b.etaHours) return a.etaHours - b.etaHours;
      if (a.totalPaise !== b.totalPaise) return a.totalPaise - b.totalPaise;
    } else {
      if (a.totalPaise !== b.totalPaise) return a.totalPaise - b.totalPaise;
      if (a.etaHours !== b.etaHours) return a.etaHours - b.etaHours;
    }
    return a.quoteId.localeCompare(b.quoteId);
  };

  const ranked = [...eligible].sort(sortFn).map((q, idx) => ({
    rank: idx + 1,
    quoteId: q.quoteId,
    supplierId: q.supplierId,
    supplierName: q.supplierName,
    supplierPageUrl: SUPPLIER_DIRECTORY.find((s) => s.id === q.supplierId)?.pageUrl ?? "",
    complete: q.effectiveComplete,
    deliveryMode: q.deliveryMode,
    etaHours: q.etaHours,
    totalPaise: q.totalPaise,
    totalFormatted: q.totalFormatted,
    expiresAtIso: q.expiresAtIso,
  }));

  const winner = ranked[0] ?? null;
  const incompleteOnlyWarning =
    winner !== null && !winner.complete
      ? "Only incomplete quotes are available; approval is blocked until a complete quote is recorded."
      : null;

  return {
    ok: true,
    mode,
    stateVersion: state.stateVersion,
    winner,
    ranked,
    excluded,
    incompleteOnlyWarning,
  };
}

export function checkPurchaseOrderApproval(
  state: RetailerState,
  args: { quoteId: string; expectedVersion: number; idempotencyKey: string; approvalConfirmed: boolean },
  now: Date = new Date()
):
  | { ok: true; replayed: true; receipt: PurchaseOrderApproval }
  | { ok: true; replayed: false; quote: RecordedQuote; supplierPageUrl: string }
  | { ok: false; reason: string; field: string } {
  const existingOrderId = state.approvalIdByIdempotencyKey[args.idempotencyKey];
  if (existingOrderId && state.approvalsByOrderId[existingOrderId]) {
    return { ok: true, replayed: true, receipt: state.approvalsByOrderId[existingOrderId] };
  }
  if (!args.approvalConfirmed) {
    return { ok: false, field: "approvalConfirmed", reason: "Explicit human approval is required before approving a purchase order." };
  }
  if (args.expectedVersion !== state.stateVersion) {
    return {
      ok: false,
      field: "expectedVersion",
      reason: `Stale stateVersion ${args.expectedVersion}; current version is ${state.stateVersion}. Refresh store state first.`,
    };
  }
  const quote = state.quotesById[args.quoteId];
  if (!quote) {
    return { ok: false, field: "quoteId", reason: `Quote ${args.quoteId} is not recorded in this tab.` };
  }
  if (!quote.integrityValid) {
    return { ok: false, field: "quoteId", reason: `Quote ${args.quoteId} failed integrity validation.` };
  }
  if (!quote.effectiveComplete) {
    return { ok: false, field: "quoteId", reason: `Quote ${args.quoteId} is incomplete (partial/missing stock) and cannot be approved as a full PO.` };
  }
  if (Date.parse(quote.expiresAtIso) <= now.getTime()) {
    return { ok: false, field: "quoteId", reason: `Quote ${args.quoteId} has expired. Request a fresh quotation.` };
  }
  const supplierPageUrl = SUPPLIER_DIRECTORY.find((s) => s.id === quote.supplierId)?.pageUrl ?? "";
  return { ok: true, replayed: false, quote, supplierPageUrl };
}

async function sha256Hex(payload: string): Promise<string> {
  const encoded = new TextEncoder().encode(payload);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function approvePurchaseOrder(
  state: RetailerState,
  args: { quoteId: string; expectedVersion: number; idempotencyKey: string; approvalConfirmed: boolean },
  now: Date = new Date()
): Promise<
  | { ok: true; replayed: boolean; nextState: RetailerState; stateVersion: number; receipt: PurchaseOrderApproval }
  | { ok: false; reason: string; field: string }
> {
  const check = checkPurchaseOrderApproval(state, args, now);
  if (!check.ok) return check;
  if (check.replayed) {
    return {
      ok: true,
      replayed: true,
      nextState: state,
      stateVersion: state.stateVersion,
      receipt: check.receipt,
    };
  }

  const canonical = JSON.stringify({
    quoteId: check.quote.quoteId,
    supplierId: check.quote.supplierId,
    totalPaise: check.quote.totalPaise,
    deliveryMode: check.quote.deliveryMode,
    lines: check.quote.lines,
    expiresAtIso: check.quote.expiresAtIso,
  });
  const quoteDigestSha256 = await sha256Hex(canonical);
  const orderNumber = Object.keys(state.approvalsByOrderId).length + 1;
  const orderApprovalId = `PO-KIR-${String(orderNumber).padStart(4, "0")}`;

  const receipt: PurchaseOrderApproval = {
    orderApprovalId,
    idempotencyKey: args.idempotencyKey,
    quoteId: check.quote.quoteId,
    supplierId: check.quote.supplierId,
    supplierName: check.quote.supplierName,
    supplierPageUrl: check.supplierPageUrl,
    deliveryMode: check.quote.deliveryMode,
    etaHours: check.quote.etaHours,
    totalPaise: check.quote.totalPaise,
    totalFormatted: check.quote.totalFormatted,
    quoteDigestSha256,
    approvedAtIso: now.toISOString(),
    status: "approved_locally_pending_supplier_reservation",
  };

  const nextVersion = state.stateVersion + 1;
  return {
    ok: true,
    replayed: false,
    stateVersion: nextVersion,
    receipt,
    nextState: {
      ...state,
      stateVersion: nextVersion,
      approvalsByOrderId: {
        ...state.approvalsByOrderId,
        [orderApprovalId]: receipt,
      },
      approvalIdByIdempotencyKey: {
        ...state.approvalIdByIdempotencyKey,
        [args.idempotencyKey]: orderApprovalId,
      },
    },
  };
}

export function lookupPurchaseOrderStatus(
  state: RetailerState,
  args: { idempotencyKey?: string; orderApprovalId?: string }
) {
  let id = args.orderApprovalId;
  if (!id && args.idempotencyKey) {
    id = state.approvalIdByIdempotencyKey[args.idempotencyKey];
  }
  if (!id || !state.approvalsByOrderId[id]) {
    return {
      ok: false,
      field: args.idempotencyKey ? "idempotencyKey" : "orderApprovalId",
      reason: "No matching purchase-order approval record found in this tab.",
    };
  }
  return {
    ok: true,
    receipt: state.approvalsByOrderId[id],
  };
}

