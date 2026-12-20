import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_RETAIL_ORIGIN } from '@dukaan/test-fixtures';
import { computeCatalogueSummary, filterCatalogue } from '../src/catalogue/index.js';
import { parseSupplierProfileId, resolveSupplierProfile } from '../src/profiles/index.js';
import { computeTierPreviewUnitPrice } from '../src/pricing/index.js';
import { generateQuoteForWholesaler, processCounterOfferForWholesaler } from '../src/quotes/index.js';
import {
  lookupReceiptByIdempotencyKey,
  processReservationForWholesaler,
  verifyReceiptIntegrity,
} from '../src/reservations/index.js';
import { createSeedState } from '../src/storage/stateFactory.js';

const NOW = '2026-12-20T10:00:00.000Z';

test('profile resolution locks distinct Alpha/Beta identities and rejects invalid input', () => {
  const alpha = resolveSupplierProfile(parseSupplierProfileId('SUPPLIER_ALPHA'));
  const beta = resolveSupplierProfile(parseSupplierProfileId('SUPPLIER_BETA'));

  assert.equal(alpha.supplierOrigin, 'http://localhost:4174');
  assert.equal(beta.supplierOrigin, 'http://localhost:4175');
  assert.notEqual(alpha.businessName, beta.businessName);
  assert.notEqual(alpha.deliveryLabel, beta.deliveryLabel);

  const overridden = resolveSupplierProfile('SUPPLIER_ALPHA', 'https://alpha.example.com');
  assert.equal(overridden.supplierOrigin, 'https://alpha.example.com');

  assert.throws(() => parseSupplierProfileId('SUPPLIER_GAMMA'));
  assert.throws(() => resolveSupplierProfile('SUPPLIER_BETA', 'https://beta.example.com/path'));
});

test('catalogue summary, filtering, and tier preview read directly from domain state', () => {
  const alpha = resolveSupplierProfile('SUPPLIER_ALPHA');
  const state = createSeedState(alpha, NOW);

  assert.equal(computeCatalogueSummary(state).totalSkus, 12);
  assert.equal(state.activityLog.length, 0);
  assert.equal(filterCatalogue(state.catalogue, 'cement', 'ALL').length, 1);
  assert.equal(filterCatalogue(state.catalogue, '', 'Electrical').length, 1);

  const oil = alpha.catalogue[0];
  assert.ok(oil);
  const preview30 = computeTierPreviewUnitPrice(oil, alpha.discountTiers, 30);
  assert.equal(preview30.discountPercent, 15);
  assert.equal(preview30.discountedUnitPrice, 114.75);
});

test('Alpha and Beta return genuinely different quotes and Beta flags cement shortfall', () => {
  const alpha = resolveSupplierProfile('SUPPLIER_ALPHA');
  const beta = resolveSupplierProfile('SUPPLIER_BETA');

  const req = {
    requestId: 'REQ-COMPARE-1',
    requesterOrigin: DEMO_RETAIL_ORIGIN,
    lines: [
      { productId: 'SKU-OIL-1L', quantity: 30 },
      { productId: 'SKU-RICE-5KG', quantity: 20 },
    ],
  };

  const alphaRes = generateQuoteForWholesaler(alpha, createSeedState(alpha, NOW), req, {
    nowIso: NOW,
    quoteId: 'Q-A-1',
    source: 'local-workbench',
  });
  const betaRes = generateQuoteForWholesaler(beta, createSeedState(beta, NOW), req, {
    nowIso: NOW,
    quoteId: 'Q-B-1',
    source: 'local-workbench',
  });

  assert.equal(alphaRes.ok, true);
  assert.equal(betaRes.ok, true);
  if (alphaRes.ok && betaRes.ok) {
    assert.equal(alphaRes.value.finalTotal, 10986.5);
    assert.equal(betaRes.value.finalTotal, 12196.2);
    assert.equal(alphaRes.state.activityLog.length, 1);
    assert.equal(betaRes.state.incomingRequestCount, 1);
  }

  const cementRes = generateQuoteForWholesaler(
    beta,
    createSeedState(beta, NOW),
    {
      requestId: 'REQ-CEM',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      lines: [{ productId: 'SKU-CEM-50KG', quantity: 30 }],
    },
    { nowIso: NOW, quoteId: 'Q-B-CEM', source: 'local-workbench' },
  );
  assert.equal(cementRes.ok, true);
  if (cementRes.ok) {
    assert.equal(cementRes.value.availabilityStatus, 'partial');
    assert.equal(cementRes.value.lines[0]?.fulfillableQuantity, 10);
  }
});

test('counter-offer, approval gate, idempotent reservation, and live stock re-quoting', async () => {
  const beta = resolveSupplierProfile('SUPPLIER_BETA');
  const seed = createSeedState(beta, NOW);

  const q1 = generateQuoteForWholesaler(
    beta,
    seed,
    {
      requestId: 'REQ-LIVE-1',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      lines: [{ productId: 'SKU-RICE-5KG', quantity: 20 }],
    },
    { nowIso: NOW, quoteId: 'Q-B-RICE', source: 'local-workbench' },
  );
  assert.equal(q1.ok, true);
  if (!q1.ok) return;

  const co = processCounterOfferForWholesaler(
    beta,
    q1.state,
    { quoteId: 'Q-B-RICE', extraDiscountPercent: 2, rationale: 'Repeat buyer' },
    { nowIso: NOW, requesterOrigin: DEMO_RETAIL_ORIGIN, source: 'local-workbench' },
  );
  assert.equal(co.ok, true);
  if (!co.ok) return;

  const blocked = await processReservationForWholesaler(
    beta,
    co.state,
    {
      quoteId: 'Q-B-RICE',
      idempotencyKey: 'PO-BETA-1',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      humanApproved: false,
      allowPartialFulfillment: false,
    },
    { nowIso: NOW, orderId: 'ORD-B-1', source: 'local-workbench' },
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.state.activityLog[0]?.category, 'error');

  const reserved = await processReservationForWholesaler(
    beta,
    blocked.state,
    {
      quoteId: 'Q-B-RICE',
      idempotencyKey: 'PO-BETA-1',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      humanApproved: true,
      allowPartialFulfillment: false,
    },
    { nowIso: NOW, orderId: 'ORD-B-1', source: 'local-workbench' },
  );
  assert.equal(reserved.ok, true);
  if (!reserved.ok) return;

  assert.equal(reserved.value.idempotentReplay, false);
  assert.equal(await verifyReceiptIntegrity(reserved.value.receipt), true);
  assert.equal(lookupReceiptByIdempotencyKey(reserved.state, 'PO-BETA-1')?.orderId, 'ORD-B-1');

  const riceAfter = reserved.state.catalogue.find((s) => s.productId === 'SKU-RICE-5KG');
  assert.equal(riceAfter?.availableQuantity, 10);

  const replay = await processReservationForWholesaler(
    beta,
    reserved.state,
    {
      quoteId: 'Q-B-RICE',
      idempotencyKey: 'PO-BETA-1',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      humanApproved: true,
      allowPartialFulfillment: false,
    },
    { nowIso: NOW, orderId: 'ORD-B-2', source: 'local-workbench' },
  );
  assert.equal(replay.ok, true);
  if (replay.ok) {
    assert.equal(replay.value.idempotentReplay, true);
    assert.equal(replay.value.receipt.orderId, 'ORD-B-1');
  }

  const q2 = generateQuoteForWholesaler(
    beta,
    replay.state,
    {
      requestId: 'REQ-LIVE-2',
      requesterOrigin: DEMO_RETAIL_ORIGIN,
      lines: [{ productId: 'SKU-RICE-5KG', quantity: 15 }],
    },
    { nowIso: NOW, quoteId: 'Q-B-RICE-2', source: 'local-workbench' },
  );
  assert.equal(q2.ok, true);
  if (q2.ok) {
    assert.equal(q2.value.availabilityStatus, 'partial');
    assert.equal(q2.value.lines[0]?.fulfillableQuantity, 10);
  }
});
