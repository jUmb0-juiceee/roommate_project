export const weights = Object.freeze({
  budget: 20,
  districts: 20,
  dates: 15,
  sleep: 10,
  clean: 15,
  visitors: 10,
  social: 5,
  tolerance: 10,
});
const maximum = Object.values(weights).reduce((a, b) => a + b, 0);
// Even a perfect remainder must reach score - 0.5. Keep ties and round out.
// Both cross products stay exact at the profile limit of 10 million.
export function budgetWindow(budget: number, score: number) {
  if (
    !Number.isSafeInteger(budget) ||
    budget < 1 ||
    budget > 10000000 ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > 100
  )
    return null;
  const denominator = 200 * weights.budget;
  const numerator = denominator - (201 - 2 * score) * maximum;
  if (numerator <= 0) return null;
  return {
    low: Math.floor((budget * numerator) / denominator),
    high: Math.ceil((budget * denominator) / numerator),
  };
}
