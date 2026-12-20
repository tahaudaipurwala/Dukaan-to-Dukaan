export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new RangeError(`Expected finite INR amount, received: ${String(rupees)}`);
  }
  const paise = Math.round(rupees * 100);
  return paise === 0 ? 0 : paise;
}

export function fromPaise(paise: number): number {
  if (!Number.isInteger(paise)) {
    throw new RangeError(`Expected integer paise amount, received: ${String(paise)}`);
  }
  const value = Number((paise / 100).toFixed(2));
  return value === 0 ? 0 : value;
}

export function roundMoney(rupees: number): number {
  return fromPaise(toPaise(rupees));
}

export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent)) {
    throw new RangeError(`Expected finite percentage, received: ${String(percent)}`);
  }
  return Math.round(percent * 100);
}

export function bpsToPercent(bps: number): number {
  if (!Number.isInteger(bps)) {
    throw new RangeError(`Expected integer basis points, received: ${String(bps)}`);
  }
  const value = Number((bps / 100).toFixed(2));
  return value === 0 ? 0 : value;
}

export function applyDiscountBpsPaise(unitPricePaise: number, discountBps: number): number {
  if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new RangeError(`Invalid unit price in paise: ${String(unitPricePaise)}`);
  }
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10000) {
    throw new RangeError(`Discount bps out of range [0, 10000]: ${String(discountBps)}`);
  }
  return Math.round((unitPricePaise * (10000 - discountBps)) / 10000);
}

/**
 * Exact minimum selling price (ceiled to 1 paisa) preserving gross margin:
 * (price - cost) / price >= minMarginRate
 */
export function ceilUnitPricePaiseForMargin(unitCostPaise: number, minMarginRate: number): number {
  if (!Number.isInteger(unitCostPaise) || unitCostPaise < 0) {
    throw new RangeError(`Invalid unit cost in paise: ${String(unitCostPaise)}`);
  }
  if (!Number.isFinite(minMarginRate) || minMarginRate < 0 || minMarginRate >= 0.95) {
    throw new RangeError(`Invalid minMarginRate [0, 0.95): ${String(minMarginRate)}`);
  }
  const denomBps = Math.round((1 - minMarginRate) * 10000);
  return Math.ceil((unitCostPaise * 10000) / denomBps);
}

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(rupees: number): string {
  return INR_FORMATTER.format(roundMoney(rupees));
}
