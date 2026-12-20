import { formatINR, roundMoney } from '@dukaan/commerce-domain';
import type { SupplierQuote } from '@dukaan/commerce-domain';

export interface RankingWeights {
  /** Demo decision weight: INR penalty per estimated delivery hour. */
  readonly deliveryCostPerHour: number;
  /** Demo decision weight: INR penalty multiplier for (1 - reliabilityScore). */
  readonly reliabilityWeight: number;
}

/** Illustrative demo weights - not real-world market research. */
export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  deliveryCostPerHour: 25,
  reliabilityWeight: 3000,
};

export interface RankedQuote {
  readonly rank: number;
  readonly quote: SupplierQuote;
  readonly isExpired: boolean;
  readonly isEligibleComplete: boolean;
  readonly deliveryPenalty: number;
  readonly reliabilityPenalty: number;
  readonly score: number;
  readonly savingsVsList: number;
}

export interface RankingReport {
  readonly ranked: readonly RankedQuote[];
  readonly recommended: RankedQuote | null;
  readonly savingsVsAlternative: number;
  readonly exceedsBudget: boolean;
  readonly budgetOverageINR: number;
  readonly weightsUsed: RankingWeights;
  readonly explanation: string;
}

export interface RankQuotesOptions {
  readonly nowIso: string;
  readonly weights?: RankingWeights;
  readonly budgetINR?: number;
}

export function rankQuotes(
  quotes: readonly SupplierQuote[],
  options: RankQuotesOptions,
): RankingReport {
  const weights = options.weights ?? DEFAULT_RANKING_WEIGHTS;
  const nowMs = Date.parse(options.nowIso);

  const scored = quotes.map((quote) => {
    const isExpired = nowMs > Date.parse(quote.expiresAt);
    const isEligibleComplete = quote.availabilityStatus === 'complete' && !isExpired;
    const deliveryPenalty = roundMoney(quote.deliveryHours * weights.deliveryCostPerHour);
    const reliabilityPenalty = roundMoney(
      weights.reliabilityWeight * (1 - quote.reliabilityScore),
    );
    const score = roundMoney(quote.finalTotal + deliveryPenalty + reliabilityPenalty);
    const savingsVsList = roundMoney(quote.listSubtotal - quote.finalTotal);

    return {
      quote,
      isExpired,
      isEligibleComplete,
      deliveryPenalty,
      reliabilityPenalty,
      score,
      savingsVsList,
    };
  });

  scored.sort((a, b) => {
    if (a.isEligibleComplete !== b.isEligibleComplete) {
      return a.isEligibleComplete ? -1 : 1;
    }
    if (a.isExpired !== b.isExpired) {
      return a.isExpired ? 1 : -1;
    }
    if (a.quote.availabilityStatus !== b.quote.availabilityStatus) {
      const order: Record<SupplierQuote['availabilityStatus'], number> = {
        complete: 0,
        partial: 1,
        unavailable: 2,
      };
      return order[a.quote.availabilityStatus] - order[b.quote.availabilityStatus];
    }
    if (a.score !== b.score) {
      return a.score - b.score;
    }
    if (a.quote.finalTotal !== b.quote.finalTotal) {
      return a.quote.finalTotal - b.quote.finalTotal;
    }
    return b.quote.reliabilityScore - a.quote.reliabilityScore;
  });

  const ranked: RankedQuote[] = scored.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));

  const first = ranked[0] ?? null;
  const recommended = first && first.isEligibleComplete ? first : null;
  const runnerUp = ranked[1]?.isEligibleComplete ? ranked[1] : null;
  const savingsVsAlternative =
    recommended && runnerUp
      ? roundMoney(runnerUp.quote.finalTotal - recommended.quote.finalTotal)
      : 0;

  const budgetINR = options.budgetINR;
  const exceedsBudget =
    recommended !== null && budgetINR !== undefined && recommended.quote.finalTotal > budgetINR;
  const budgetOverageINR =
    recommended !== null && exceedsBudget && budgetINR !== undefined
      ? roundMoney(recommended.quote.finalTotal - budgetINR)
      : 0;

  let explanation: string;
  if (!recommended) {
    explanation =
      'No supplier provided a complete, unexpired quotation for all requested products.';
  } else {
    const budgetPart = exceedsBudget
      ? ` Warning: exceeds shop budget by ${formatINR(budgetOverageINR)}.`
      : '';
    const altPart = runnerUp
      ? ` Outranks ${runnerUp.quote.supplierName} (score ${runnerUp.score.toFixed(2)} vs ${recommended.score.toFixed(2)}; price delta ${formatINR(savingsVsAlternative)}).`
      : ' Only eligible complete quotation received.';
    explanation =
      `${recommended.quote.supplierName} recommended at ${formatINR(recommended.quote.finalTotal)} ` +
      `(saving ${formatINR(recommended.savingsVsList)} off list, ${recommended.quote.deliveryLabel}, ` +
      `reliability ${(recommended.quote.reliabilityScore * 100).toFixed(0)}%).` +
      altPart +
      budgetPart;
  }

  return {
    ranked,
    recommended,
    savingsVsAlternative,
    exceedsBudget,
    budgetOverageINR,
    weightsUsed: weights,
    explanation,
  };
}

export interface CounterOfferSuggestion {
  readonly shouldRequest: boolean;
  readonly suggestedExtraDiscountPercent: number;
  readonly reason: string;
}

export function suggestCounterOffer(
  quote: SupplierQuote,
  nowIso: string,
  targetExtraDiscountPercent = 3,
): CounterOfferSuggestion {
  if (quote.counterOfferStatus !== 'none') {
    return {
      shouldRequest: false,
      suggestedExtraDiscountPercent: 0,
      reason: 'Counter-offer round already completed for this quote.',
    };
  }
  if (Date.parse(nowIso) > Date.parse(quote.expiresAt)) {
    return {
      shouldRequest: false,
      suggestedExtraDiscountPercent: 0,
      reason: 'Quote has expired.',
    };
  }
  if (quote.availabilityStatus !== 'complete') {
    return {
      shouldRequest: false,
      suggestedExtraDiscountPercent: 0,
      reason: 'Skipping counter-offer on incomplete quote.',
    };
  }
  const bounded = Math.min(5, Math.max(1, targetExtraDiscountPercent));
  return {
    shouldRequest: true,
    suggestedExtraDiscountPercent: bounded,
    reason: `Complete quote eligible for one bounded counter-offer of +${bounded} percentage points.`,
  };
}
