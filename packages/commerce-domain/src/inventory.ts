import type {
  OrderReceipt,
  ReorderCandidate,
  RetailInventoryItem,
  RetailInventoryUpdateResult,
} from './types.js';

export function calculateReorderQuantity(
  currentStock: number,
  reorderThreshold: number,
  preferredReorderQuantity: number,
): number {
  if (currentStock < 0 || reorderThreshold < 0 || preferredReorderQuantity < 0) {
    throw new RangeError('Stock, threshold, and preferred reorder quantity must be non-negative.');
  }
  const targetGap = 2 * reorderThreshold - currentStock;
  return Math.max(preferredReorderQuantity, targetGap);
}

export function isLowStock(item: RetailInventoryItem): boolean {
  return item.currentQuantity <= item.reorderThreshold;
}

export function detectLowStockItems(
  items: readonly RetailInventoryItem[],
): readonly ReorderCandidate[] {
  return items.filter(isLowStock).map((item) => ({
    productId: item.productId,
    name: item.name,
    unit: item.unit,
    currentQuantity: item.currentQuantity,
    reorderThreshold: item.reorderThreshold,
    preferredReorderQuantity: item.preferredReorderQuantity,
    recommendedQuantity: calculateReorderQuantity(
      item.currentQuantity,
      item.reorderThreshold,
      item.preferredReorderQuantity,
    ),
  }));
}

export interface SaleSimulationResult {
  readonly items: readonly RetailInventoryItem[];
  readonly decrementedQuantity: number;
  readonly crossedThreshold: boolean;
}

export function simulateCustomerSale(
  items: readonly RetailInventoryItem[],
  productId: string,
  quantitySold: number,
  nowIso: string,
): SaleSimulationResult {
  if (!Number.isInteger(quantitySold) || quantitySold <= 0) {
    throw new RangeError(`quantitySold must be a positive integer, received: ${String(quantitySold)}`);
  }

  let found = false;
  let decrementedQuantity = 0;
  let crossedThreshold = false;

  const updated = items.map((item) => {
    if (item.productId !== productId) {
      return item;
    }
    found = true;
    const wasLow = isLowStock(item);
    const nextQty = Math.max(0, item.currentQuantity - quantitySold);
    decrementedQuantity = item.currentQuantity - nextQty;
    const nowLow = nextQty <= item.reorderThreshold;
    crossedThreshold = !wasLow && nowLow;

    return {
      ...item,
      currentQuantity: nextQty,
      lastUpdatedAt: nowIso,
    };
  });

  if (!found) {
    throw new Error(`Product not found in retail inventory: ${productId}`);
  }

  return { items: updated, decrementedQuantity, crossedThreshold };
}

export interface RushHourResult {
  readonly items: readonly RetailInventoryItem[];
  readonly crossedProductIds: readonly string[];
}

export function simulateRushHour(
  items: readonly RetailInventoryItem[],
  salesByProductId: Readonly<Record<string, number>>,
  nowIso: string,
): RushHourResult {
  let current = items;
  const crossedProductIds: string[] = [];

  for (const [productId, qty] of Object.entries(salesByProductId)) {
    if (!Number.isInteger(qty) || qty <= 0) {
      continue;
    }
    const exists = current.some((item) => item.productId === productId);
    if (!exists) {
      continue;
    }
    const step = simulateCustomerSale(current, productId, qty, nowIso);
    current = step.items;
    if (step.crossedThreshold) {
      crossedProductIds.push(productId);
    }
  }

  return { items: current, crossedProductIds };
}

export function applyConfirmedReceiptToRetailInventory(
  items: readonly RetailInventoryItem[],
  processedOrderIds: readonly string[],
  receipt: OrderReceipt,
  nowIso: string,
): RetailInventoryUpdateResult {
  if (receipt.status !== 'confirmed') {
    return {
      updatedItems: items,
      processedOrderIds,
      applied: false,
      reason: `Receipt ${receipt.orderId} is not confirmed.`,
    };
  }

  if (processedOrderIds.includes(receipt.orderId)) {
    return {
      updatedItems: items,
      processedOrderIds,
      applied: false,
      reason: `Receipt ${receipt.orderId} was already applied to retail inventory.`,
    };
  }

  const additions = new Map<string, number>();
  for (const line of receipt.lines) {
    additions.set(line.productId, (additions.get(line.productId) ?? 0) + line.quantity);
  }

  const updatedItems = items.map((item) => {
    const added = additions.get(item.productId) ?? 0;
    if (added === 0) {
      return item;
    }
    return {
      ...item,
      currentQuantity: item.currentQuantity + added,
      lastUpdatedAt: nowIso,
    };
  });

  return {
    updatedItems,
    processedOrderIds: [...processedOrderIds, receipt.orderId],
    applied: true,
    reason: `Applied ${receipt.lines.length} fulfilled line(s) from order ${receipt.orderId}.`,
  };
}
