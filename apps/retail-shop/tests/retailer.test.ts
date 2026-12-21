import test from "node:test";
import assert from "node:assert/strict";
import {
  approvePurchaseOrder,
  buildRestockPlan,
  compareSupplierQuotes,
  createInitialRetailerState,
  recordSupplierQuote,
  updateInventoryStock,
} from "../src/retailerService.js";

const FIXED_NOW = new Date("2026-12-21T06:00:00.000Z");
const FUTURE_EXP = "2026-12-22T06:00:00.000Z";
const PAST_EXP = "2026-12-20T06:00:00.000Z";

test("restock plan uses SKU-aligned stock and computes max(preferred, 2*threshold - stock)", () => {
  const state = createInitialRetailerState();
  const plan = buildRestockPlan(state);
  // Oil 12<=20 => max(30, 28) = 30; Rice 8<=12 => max(20, 16) = 20; Cement 10<=12 => max(30, 14) = 30
  assert.equal(plan.lineCount, 3);
  assert.equal(plan.lines.find((l) => l.productId === "SKU-OIL-1L")?.reorderQty, 30);
  assert.equal(plan.lines.find((l) => l.productId === "SKU-RICE-5KG")?.reorderQty, 20);
  assert.equal(plan.lines.find((l) => l.productId === "SKU-CEM-50KG")?.reorderQty, 30);
  assert.ok(plan.suggestedPartnerRequest.length <= 140);

  const updated = updateInventoryStock(state, [{ productId: "SKU-OIL-1L", stock: 2 }]);
  assert.equal(updated.ok, true);
  if (updated.ok) {
    const plan2 = buildRestockPlan(updated.nextState);
    assert.equal(plan2.lines.find((l) => l.productId === "SKU-OIL-1L")?.reorderQty, 38);
  }
});

test("recordSupplierQuote rejects tampered totals and blocks incomplete quotes from beating complete", () => {
  let state = createInitialRetailerState();

  const tampered = recordSupplierQuote(
    state,
    {
      supplierId: "alpha",
      supplierName: "Wholesaler Alpha",
      quoteId: "Q-BAD",
      deliveryMode: "delivery",
      etaHours: 24,
      expiresAtIso: FUTURE_EXP,
      isComplete: true,
      subtotalPaise: 100000,
      discountPaise: 0,
      deliveryFeePaise: 5000,
      totalPaise: 99999,
      lines: [{ productId: "SKU-OIL-1L", requestedQty: 10, quotedQty: 10, unitPricePaise: 10000, lineTotalPaise: 100000, status: "available" }],
    },
    FIXED_NOW
  );
  assert.equal(tampered.ok, false);

  const qAlpha = recordSupplierQuote(
    state,
    {
      supplierId: "alpha",
      supplierName: "Wholesaler Alpha",
      quoteId: "Q-ALPHA",
      deliveryMode: "delivery",
      etaHours: 36,
      expiresAtIso: FUTURE_EXP,
      isComplete: true,
      subtotalPaise: 1100000,
      discountPaise: 50000,
      deliveryFeePaise: 48650,
      totalPaise: 1098650,
      lines: [
        { productId: "SKU-OIL-1L", requestedQty: 30, quotedQty: 30, unitPricePaise: 25000, lineTotalPaise: 750000, status: "available" },
        { productId: "SKU-RICE-5KG", requestedQty: 20, quotedQty: 20, unitPricePaise: 17500, lineTotalPaise: 350000, status: "available" },
      ],
    },
    FIXED_NOW
  );
  assert.equal(qAlpha.ok, true);
  if (qAlpha.ok) state = qAlpha.nextState;

  const qBetaFast = recordSupplierQuote(
    state,
    {
      supplierId: "beta",
      supplierName: "Wholesaler Beta",
      quoteId: "Q-BETA-FAST",
      deliveryMode: "delivery",
      etaHours: 12,
      expiresAtIso: FUTURE_EXP,
      isComplete: true,
      subtotalPaise: 1200000,
      discountPaise: 0,
      deliveryFeePaise: 19620,
      totalPaise: 1219620,
      lines: [
        { productId: "SKU-OIL-1L", requestedQty: 30, quotedQty: 30, unitPricePaise: 26000, lineTotalPaise: 780000, status: "available" },
        { productId: "SKU-RICE-5KG", requestedQty: 20, quotedQty: 20, unitPricePaise: 21000, lineTotalPaise: 420000, status: "available" },
      ],
    },
    FIXED_NOW
  );
  assert.equal(qBetaFast.ok, true);
  if (qBetaFast.ok) state = qBetaFast.nextState;

  const qPartialCheap = recordSupplierQuote(
    state,
    {
      supplierId: "beta",
      supplierName: "Wholesaler Beta",
      quoteId: "Q-PARTIAL-CHEAP",
      deliveryMode: "pickup",
      etaHours: 6,
      expiresAtIso: FUTURE_EXP,
      isComplete: true,
      subtotalPaise: 500000,
      discountPaise: 0,
      deliveryFeePaise: 0,
      totalPaise: 500000,
      lines: [{ productId: "SKU-CEM-50KG", requestedQty: 30, quotedQty: 10, unitPricePaise: 50000, lineTotalPaise: 500000, status: "partial" }],
    },
    FIXED_NOW
  );
  assert.equal(qPartialCheap.ok, true);
  if (qPartialCheap.ok) {
    assert.equal(qPartialCheap.quote.effectiveComplete, false);
    state = qPartialCheap.nextState;
  }

  const balanced = compareSupplierQuotes(state, "balanced", undefined, FIXED_NOW);
  assert.equal(balanced.winner?.quoteId, "Q-ALPHA");
  const urgent = compareSupplierQuotes(state, "urgent", undefined, FIXED_NOW);
  assert.equal(urgent.winner?.quoteId, "Q-BETA-FAST");
});

test("approvePurchaseOrder enforces approval, version, expiry, idempotency, and SHA-256 digest", async () => {
  let state = createInitialRetailerState();
  const qOk = recordSupplierQuote(
    state,
    {
      supplierId: "alpha",
      supplierName: "Wholesaler Alpha",
      quoteId: "Q-OK",
      deliveryMode: "delivery",
      etaHours: 24,
      expiresAtIso: FUTURE_EXP,
      isComplete: true,
      subtotalPaise: 500000,
      discountPaise: 0,
      deliveryFeePaise: 0,
      totalPaise: 500000,
      lines: [{ productId: "SKU-OIL-1L", requestedQty: 20, quotedQty: 20, unitPricePaise: 25000, lineTotalPaise: 500000, status: "available" }],
    },
    FIXED_NOW
  );
  assert.equal(qOk.ok, true);
  if (qOk.ok) state = qOk.nextState;

  const qExp = recordSupplierQuote(
    state,
    {
      supplierId: "beta",
      supplierName: "Wholesaler Beta",
      quoteId: "Q-EXP",
      deliveryMode: "delivery",
      etaHours: 12,
      expiresAtIso: PAST_EXP,
      isComplete: true,
      subtotalPaise: 400000,
      discountPaise: 0,
      deliveryFeePaise: 0,
      totalPaise: 400000,
      lines: [{ productId: "SKU-OIL-1L", requestedQty: 20, quotedQty: 20, unitPricePaise: 20000, lineTotalPaise: 400000, status: "available" }],
    },
    FIXED_NOW
  );
  assert.equal(qExp.ok, true);
  if (qExp.ok) state = qExp.nextState;

  const noApprove = await approvePurchaseOrder(
    state,
    { quoteId: "Q-OK", expectedVersion: state.stateVersion, idempotencyKey: "idem-001", approvalConfirmed: false },
    FIXED_NOW
  );
  assert.equal(noApprove.ok, false);

  const stale = await approvePurchaseOrder(
    state,
    { quoteId: "Q-OK", expectedVersion: 0, idempotencyKey: "idem-001", approvalConfirmed: true },
    FIXED_NOW
  );
  assert.equal(stale.ok, false);

  const expired = await approvePurchaseOrder(
    state,
    { quoteId: "Q-EXP", expectedVersion: state.stateVersion, idempotencyKey: "idem-exp", approvalConfirmed: true },
    FIXED_NOW
  );
  assert.equal(expired.ok, false);

  const approved = await approvePurchaseOrder(
    state,
    { quoteId: "Q-OK", expectedVersion: state.stateVersion, idempotencyKey: "idem-001", approvalConfirmed: true },
    FIXED_NOW
  );
  assert.equal(approved.ok, true);
  if (approved.ok) {
    assert.equal(approved.replayed, false);
    assert.equal(approved.receipt.quoteDigestSha256.length, 64);
    assert.equal(approved.receipt.status, "approved_locally_pending_supplier_reservation");

    const replay = await approvePurchaseOrder(
      approved.nextState,
      { quoteId: "Q-OK", expectedVersion: 999, idempotencyKey: "idem-001", approvalConfirmed: true },
      FIXED_NOW
    );
    assert.equal(replay.ok, true);
    if (replay.ok) {
      assert.equal(replay.replayed, true);
      assert.equal(replay.receipt.orderApprovalId, approved.receipt.orderApprovalId);
    }
  }
});
