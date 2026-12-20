import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyConfirmedReceiptToRetailInventory,
  buildSupplierQuote,
  calculateReorderQuantity,
  canonicalizeJson,
  ceilUnitPricePaiseForMargin,
  detectLowStockItems,
  evaluateCounterOffer,
  findReceiptByIdempotencyKey,
  formatINR,
  reserveOrder,
  resolveEligibleDiscountPercent,
  simulateCustomerSale,
  toPaise,
  verifyReceiptDigest,
} from '../src/index.js';
import type { RetailInventoryItem, SupplierProfile, SupplierState } from '../src/index.js';

const NOW = '2026-12-20T09:00:00.000Z';

const ALPHA_TIERS = [
  { minQuantity: 50, maxQuantity: null, discountPercent: 20 },
  { minQuantity: 1, maxQuantity: 9, discountPercent: 0 },
  { minQuantity: 25, maxQuantity: 49, discountPercent: 15 },
  { minQuantity: 10, maxQuantity: 24, discountPercent: 8 },
] as const;

const SAMPLE_SUPPLIER: SupplierProfile = {
  supplierId: 'SUPPLIER_ALPHA',
  businessName: 'Test Wholesale',
  agentName: 'test-wholesale-agent',
  supplierOrigin: 'http://localhost:4174',
  deliveryHours: 36,
  deliveryStartHours: 36,
  deliveryEndHours: 48,
  deliveryLabel: '36-48 hrs',
  reliabilityScore: 0.91,
  discountTiers: ALPHA_TIERS,
  catalogue: [
    {
      productId: 'SKU-OIL-1L',
      name: 'Cooking Oil 1L',
      category: 'FMCG',
      unit: 'litre',
      baseWholesalePrice: 135,
      unitCost: 97.2,
      availableQuantity: 100,
      minMarginRate: 0.06,
    },
    {
      productId: 'SKU-CEM-50KG',
      name: 'Cement 50kg',
      category: 'Hardware',
      unit: 'bag',
      baseWholesalePrice: 395,
      unitCost: 312.84,
      availableQuantity: 60,
      minMarginRate: 0.1,
    },
  ],
};

test('paise and margin floor helpers avoid floating-point drift', () => {
  assert.equal(toPaise(135.5), 13550);
  assert.equal(ceilUnitPricePaiseForMargin(31284, 0.1), 34760);
  assert.equal(ceilUnitPricePaiseForMargin(9720, 0.06), 10341);
  assert.match(formatINR(12196.2), /12,196\.20/);
});

test('discount tiers pick highest eligible tier regardless of array order', () => {
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 1), 0);
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 9), 0);
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 10), 8);
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 24), 8);
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 25), 15);
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 50), 20);
  assert.equal(resolveEligibleDiscountPercent(ALPHA_TIERS, 150), 20);
});

test('reorder quantity follows max(preferred, 2*threshold - stock)', () => {
  assert.equal(calculateReorderQuantity(12, 20, 30), 30);
  assert.equal(calculateReorderQuantity(5, 20, 30), 35);

  const inv: RetailInventoryItem[] = [
    {
      productId: 'SKU-OIL-1L',
      name: 'Cooking Oil 1L',
      category: 'FMCG',
      unit: 'litre',
      currentQuantity: 22,
      reorderThreshold: 20,
      preferredReorderQuantity: 30,
      costPrice: 132,
      sellingPrice: 152,
      dailySalesVelocity: 8,
      lastUpdatedAt: NOW,
    },
  ];
  assert.equal(detectLowStockItems(inv).length, 0);

  const sale = simulateCustomerSale(inv, 'SKU-OIL-1L', 3, NOW);
  assert.equal(sale.crossedThreshold, true);
  assert.equal(sale.decrementedQuantity, 3);
  assert.equal(detectLowStockItems(sale.items)[0]?.recommendedQuantity, 30);
});

test('partial stock and missing SKUs are flagged without inflating availability', () => {
  const quote = buildSupplierQuote(
    SAMPLE_SUPPLIER,
    {
      requestId: 'req-1',
      requesterOrigin: 'http://localhost:4173',
      lines: [
        { productId: 'SKU-OIL-1L', quantity: 120 },
        { productId: 'SKU-UNKNOWN', quantity: 5 },
      ],
    },
    { quoteId: 'q-partial', nowIso: NOW, ttlMinutes: 30 },
  );

  assert.equal(quote.availabilityStatus, 'partial');
  assert.equal(quote.lines[0]?.status, 'insufficient');
  assert.equal(quote.lines[0]?.fulfillableQuantity, 100);
  assert.equal(quote.lines[1]?.status, 'not_carried');
  assert.equal(quote.lines[1]?.fulfillableQuantity, 0);
  assert.equal(quote.finalTotal, 10800);
});

test('counter-offer supports accept, partial counter, reject, and 1-round limit', () => {
  const quote50 = buildSupplierQuote(
    SAMPLE_SUPPLIER,
    {
      requestId: 'req-2',
      requesterOrigin: 'http://localhost:4173',
      lines: [{ productId: 'SKU-OIL-1L', quantity: 50 }],
    },
    { quoteId: 'q-50', nowIso: NOW },
  );

  const accepted = evaluateCounterOffer(
    SAMPLE_SUPPLIER,
    quote50,
    { quoteId: 'q-50', extraDiscountPercent: 2, rationale: 'Repeat buyer' },
    NOW,
  );
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.appliedExtraDiscountPercent, 2);
  assert.equal(accepted.updatedQuote.finalTotal, 5265);

  const secondRound = evaluateCounterOffer(
    SAMPLE_SUPPLIER,
    accepted.updatedQuote,
    { quoteId: 'q-50', extraDiscountPercent: 1, rationale: 'Try again' },
    NOW,
  );
  assert.equal(secondRound.status, 'rejected');

  const countered = evaluateCounterOffer(
    SAMPLE_SUPPLIER,
    quote50,
    { quoteId: 'q-50', extraDiscountPercent: 5, rationale: 'Bulk ask' },
    NOW,
  );
  assert.equal(countered.status, 'countered');
  assert.equal(countered.appliedExtraDiscountPercent, 3.4);
  assert.equal(countered.updatedQuote.finalTotal, 5170.5);

  const zeroHeadroomSupplier: SupplierProfile = {
    ...SAMPLE_SUPPLIER,
    discountTiers: [{ minQuantity: 50, maxQuantity: null, discountPercent: 12 }],
  };
  const cemQuote = buildSupplierQuote(
    zeroHeadroomSupplier,
    {
      requestId: 'req-cem',
      requesterOrigin: 'http://localhost:4173',
      lines: [{ productId: 'SKU-CEM-50KG', quantity: 50 }],
    },
    { quoteId: 'q-cem', nowIso: NOW },
  );
  const rejected = evaluateCounterOffer(
    zeroHeadroomSupplier,
    cemQuote,
    { quoteId: 'q-cem', extraDiscountPercent: 1, rationale: 'Discount ask' },
    NOW,
  );
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.appliedExtraDiscountPercent, 0);

  const outOfRange = evaluateCounterOffer(
    SAMPLE_SUPPLIER,
    quote50,
    { quoteId: 'q-50', extraDiscountPercent: 6, rationale: 'Too high' },
    NOW,
  );
  assert.equal(outOfRange.status, 'rejected');
});

test('reservation enforces approval, expiry, live stock, idempotency, and SHA-256 digest', async () => {
  const quote = buildSupplierQuote(
    SAMPLE_SUPPLIER,
    {
      requestId: 'req-res',
      requesterOrigin: 'http://localhost:4173',
      lines: [{ productId: 'SKU-OIL-1L', quantity: 30 }],
    },
    { quoteId: 'q-res', nowIso: NOW, ttlMinutes: 15 },
  );

  const initialState: SupplierState = {
    supplierId: 'SUPPLIER_ALPHA',
    catalogue: SAMPLE_SUPPLIER.catalogue,
    receiptsByOrderId: {},
    orderIdByIdempotencyKey: {},
  };

  const unapproved = await reserveOrder(
    initialState,
    quote,
    {
      quoteId: 'q-res',
      idempotencyKey: 'idem-1',
      requesterOrigin: 'http://localhost:4173',
      humanApproved: false,
      allowPartialFulfillment: false,
    },
    { orderId: 'ORD-001', nowIso: NOW },
  );
  assert.equal(unapproved.result.ok, false);
  if (!unapproved.result.ok) {
    assert.equal(unapproved.result.code, 'approval_required');
  }

  const expired = await reserveOrder(
    initialState,
    quote,
    {
      quoteId: 'q-res',
      idempotencyKey: 'idem-exp',
      requesterOrigin: 'http://localhost:4173',
      humanApproved: true,
      allowPartialFulfillment: false,
    },
    { orderId: 'ORD-002', nowIso: '2026-12-20T10:00:00.000Z' },
  );
  assert.equal(expired.result.ok, false);
  if (!expired.result.ok) {
    assert.equal(expired.result.code, 'quote_expired');
  }

  const committed = await reserveOrder(
    initialState,
    quote,
    {
      quoteId: 'q-res',
      idempotencyKey: 'idem-1',
      requesterOrigin: 'http://localhost:4173',
      humanApproved: true,
      allowPartialFulfillment: false,
    },
    { orderId: 'ORD-001', nowIso: NOW },
  );
  assert.equal(committed.result.ok, true);
  assert.equal(committed.nextState.catalogue[0]?.availableQuantity, 70);

  if (committed.result.ok) {
    assert.equal(committed.result.idempotentReplay, false);
    assert.equal(await verifyReceiptDigest(committed.result.receipt), true);
    const tampered = { ...committed.result.receipt, totalAmount: 1 };
    assert.equal(await verifyReceiptDigest(tampered), false);

    assert.equal(
      findReceiptByIdempotencyKey(committed.nextState, 'idem-1')?.orderId,
      'ORD-001',
    );

    const replay = await reserveOrder(
      committed.nextState,
      quote,
      {
        quoteId: 'q-res',
        idempotencyKey: 'idem-1',
        requesterOrigin: 'http://localhost:4173',
        humanApproved: true,
        allowPartialFulfillment: false,
      },
      { orderId: 'ORD-999', nowIso: NOW },
    );
    assert.equal(replay.result.ok, true);
    if (replay.result.ok) {
      assert.equal(replay.result.idempotentReplay, true);
      assert.equal(replay.result.receipt.orderId, 'ORD-001');
    }
    assert.equal(replay.nextState.catalogue[0]?.availableQuantity, 70);

    const retailInv: RetailInventoryItem[] = [
      {
        productId: 'SKU-OIL-1L',
        name: 'Cooking Oil 1L',
        category: 'FMCG',
        unit: 'litre',
        currentQuantity: 10,
        reorderThreshold: 20,
        preferredReorderQuantity: 30,
        costPrice: 132,
        sellingPrice: 152,
        dailySalesVelocity: 8,
        lastUpdatedAt: NOW,
      },
    ];
    const firstApply = applyConfirmedReceiptToRetailInventory(
      retailInv,
      [],
      committed.result.receipt,
      NOW,
    );
    assert.equal(firstApply.applied, true);
    assert.equal(firstApply.updatedItems[0]?.currentQuantity, 40);

    const secondApply = applyConfirmedReceiptToRetailInventory(
      firstApply.updatedItems,
      firstApply.processedOrderIds,
      committed.result.receipt,
      NOW,
    );
    assert.equal(secondApply.applied, false);
    assert.equal(secondApply.updatedItems[0]?.currentQuantity, 40);
  }

  assert.equal(canonicalizeJson({ b: 2, a: 1 }), canonicalizeJson({ a: 1, b: 2 }));
});
