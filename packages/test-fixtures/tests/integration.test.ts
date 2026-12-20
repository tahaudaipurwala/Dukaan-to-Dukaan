import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyConfirmedReceiptToRetailInventory,
  buildSupplierQuote,
  detectLowStockItems,
  evaluateCounterOffer,
  reserveOrder,
  verifyReceiptDigest,
} from '@dukaan/commerce-domain';
import { rankQuotes, suggestCounterOffer } from '@dukaan/procurement-engine';
import { validateOrderReceipt, validateQuoteRequest, validateSupplierQuote } from '@dukaan/validation';
import {
  DEMO_RETAIL_INVENTORY,
  DEMO_RETAIL_ORIGIN,
  SEED_TIMESTAMP_ISO,
  SUPPLIER_ALPHA_PROFILE,
  SUPPLIER_BETA_PROFILE,
} from '../src/index.js';

test('end-to-end deterministic procurement: Alpha wins balanced, Beta wins urgent', async () => {
  const candidates = detectLowStockItems(DEMO_RETAIL_INVENTORY);
  assert.equal(candidates.length, 2);

  const quoteReq = {
    requestId: 'REQ-DEMO-1',
    requesterOrigin: DEMO_RETAIL_ORIGIN,
    lines: candidates.map((c) => ({ productId: c.productId, quantity: c.recommendedQuantity })),
  };
  const validReq = validateQuoteRequest(quoteReq);
  assert.equal(validReq.ok, true);

  const alphaQuote = buildSupplierQuote(SUPPLIER_ALPHA_PROFILE, quoteReq, {
    quoteId: 'Q-ALPHA-1',
    nowIso: SEED_TIMESTAMP_ISO,
  });
  const betaQuote = buildSupplierQuote(SUPPLIER_BETA_PROFILE, quoteReq, {
    quoteId: 'Q-BETA-1',
    nowIso: SEED_TIMESTAMP_ISO,
  });

  assert.equal(validateSupplierQuote(alphaQuote).ok, true);
  assert.equal(validateSupplierQuote(betaQuote).ok, true);
  assert.equal(alphaQuote.finalTotal, 10986.5);
  assert.equal(betaQuote.finalTotal, 12196.2);

  const balanced = rankQuotes([alphaQuote, betaQuote], {
    nowIso: SEED_TIMESTAMP_ISO,
    budgetINR: 10000,
  });
  assert.equal(balanced.recommended?.quote.supplierId, 'SUPPLIER_ALPHA');
  assert.equal(balanced.exceedsBudget, true);
  assert.equal(balanced.budgetOverageINR, 986.5);

  const urgent = rankQuotes([alphaQuote, betaQuote], {
    nowIso: SEED_TIMESTAMP_ISO,
    weights: { deliveryCostPerHour: 60, reliabilityWeight: 3000 },
  });
  assert.equal(urgent.recommended?.quote.supplierId, 'SUPPLIER_BETA');

  const suggestion = suggestCounterOffer(alphaQuote, SEED_TIMESTAMP_ISO, 3);
  assert.equal(suggestion.shouldRequest, true);
  const alphaNegotiation = evaluateCounterOffer(
    SUPPLIER_ALPHA_PROFILE,
    alphaQuote,
    {
      quoteId: alphaQuote.quoteId,
      extraDiscountPercent: suggestion.suggestedExtraDiscountPercent,
      rationale: 'Competitive comparison',
    },
    SEED_TIMESTAMP_ISO,
  );
  assert.equal(alphaNegotiation.status, 'accepted');
  assert.equal(validateSupplierQuote(alphaNegotiation.updatedQuote).ok, true);

  const alphaState = {
    supplierId: SUPPLIER_ALPHA_PROFILE.supplierId,
    catalogue: SUPPLIER_ALPHA_PROFILE.catalogue,
    receiptsByOrderId: {},
    orderIdByIdempotencyKey: {},
  };
  const outcome = await reserveOrder(
    alphaState,
    alphaNegotiation.updatedQuote,
    {
      quoteId: alphaQuote.quoteId,
      idempotencyKey: 'PO-DEMO-001',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      humanApproved: true,
      allowPartialFulfillment: false,
    },
    { orderId: 'ORD-DEMO-001', nowIso: SEED_TIMESTAMP_ISO },
  );
  assert.equal(outcome.result.ok, true);
  if (outcome.result.ok) {
    assert.equal(validateOrderReceipt(outcome.result.receipt).ok, true);
    assert.equal(await verifyReceiptDigest(outcome.result.receipt), true);
    const updatedRetail = applyConfirmedReceiptToRetailInventory(
      DEMO_RETAIL_INVENTORY,
      [],
      outcome.result.receipt,
      SEED_TIMESTAMP_ISO,
    );
    assert.equal(updatedRetail.applied, true);
    assert.equal(updatedRetail.updatedItems[0]?.currentQuantity, 42);
    assert.equal(updatedRetail.updatedItems[1]?.currentQuantity, 28);
  }
});

test('incomplete lower-cost quote never beats a complete quote, and tampered quotes fail validation', () => {
  const cementReq = {
    requestId: 'REQ-CEM-1',
    requesterOrigin: DEMO_RETAIL_ORIGIN,
    lines: [{ productId: 'SKU-CEM-50KG', quantity: 30 }],
  };
  const alphaQuote = buildSupplierQuote(SUPPLIER_ALPHA_PROFILE, cementReq, {
    quoteId: 'Q-A-CEM',
    nowIso: SEED_TIMESTAMP_ISO,
  });
  const betaQuote = buildSupplierQuote(SUPPLIER_BETA_PROFILE, cementReq, {
    quoteId: 'Q-B-CEM',
    nowIso: SEED_TIMESTAMP_ISO,
  });

  assert.equal(betaQuote.availabilityStatus, 'partial');
  assert.ok(betaQuote.finalTotal < alphaQuote.finalTotal);

  const report = rankQuotes([betaQuote, alphaQuote], { nowIso: SEED_TIMESTAMP_ISO });
  assert.equal(report.recommended?.quote.supplierId, 'SUPPLIER_ALPHA');

  const tampered = { ...alphaQuote, finalTotal: 1 };
  const checked = validateSupplierQuote(tampered);
  assert.equal(checked.ok, false);
  if (!checked.ok) {
    assert.ok(checked.errors.some((e) => e.path === 'finalTotal'));
  }
});
