// Pure, DB-free money-splitting utility for the Sözleşme "Tek Giriş" flow.
//
// A single contract-level amount (a bulk installment or collection) is split
// across the contract's Sales proportionally to each Sale's price, producing the
// per-Sale ledger shares. The hard requirement is EXACTNESS: the returned shares
// must sum to EXACTLY the input total, never off by a cent, no matter how the
// ratios round. We achieve that by working entirely in integer cents and using
// the largest-remainder (Hamilton) method to hand out the leftover cents.
//
// This supersedes the "dump the whole remainder on the last Sale" sketch with a
// fairer — but still fully deterministic — rule: the leftover cents go to the
// Sales with the largest fractional remainders, ties broken by ascending input
// index. Determinism + exactness are guaranteed and unit-tested
// (scripts/test-contract.ts).

export interface DistributableSale {
  /** Stable identifier echoed back on the matching share. */
  id: string;
  /** The Sale's price (EUR). Used only as a relative weight. */
  priceEur: number;
}

export interface DistributedShare {
  id: string;
  /** This Sale's share of the total (EUR, 2 decimals). */
  amountEur: number;
}

/** Round a EUR amount to whole cents (avoids binary-float dust like 0.1+0.2). */
function toCents(eur: number): number {
  return Math.round(eur * 100);
}

/**
 * Split `totalAmountEur` across `sales` by price ratio. The sum of the returned
 * `amountEur` values always equals `totalAmountEur` to the cent.
 *
 * Edge cases:
 *  - empty `sales` → `[]`.
 *  - a single Sale → it receives the entire total.
 *  - all prices zero (ratio undefined) → the total is split as evenly as cents
 *    allow (equal weights), still summing exactly.
 * Input order is preserved in the output.
 */
export function distributeByPriceRatio(
  totalAmountEur: number,
  sales: readonly DistributableSale[],
): DistributedShare[] {
  if (sales.length === 0) return [];

  const totalCents = toCents(totalAmountEur);

  // Negative prices are meaningless as weights — clamp to 0.
  const rawWeights = sales.map((s) => Math.max(0, toCents(s.priceEur)));
  const rawWeightSum = rawWeights.reduce((sum, w) => sum + w, 0);

  // Fallback to equal weights when every price is zero.
  const weights = rawWeightSum === 0 ? sales.map(() => 1) : rawWeights;
  const weightSum = rawWeightSum === 0 ? sales.length : rawWeightSum;

  // Ideal (fractional) share per Sale, then floor to whole cents.
  const ideal = weights.map((w) => (totalCents * w) / weightSum);
  const shares = ideal.map((x) => Math.floor(x));

  const floored = shares.reduce((sum, c) => sum + c, 0);
  let leftover = totalCents - floored; // integer, 0 <= leftover < sales.length

  // Largest-remainder: give the leftover cents to the largest fractional parts,
  // ties broken by ascending index → deterministic and order-stable.
  const byRemainder = ideal
    .map((x, index) => ({ index, remainder: x - Math.floor(x) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (let i = 0; leftover > 0; i += 1, leftover -= 1) {
    shares[byRemainder[i % byRemainder.length].index] += 1;
  }

  return sales.map((sale, index) => ({
    id: sale.id,
    amountEur: shares[index] / 100,
  }));
}
