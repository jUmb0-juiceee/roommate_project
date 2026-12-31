// match() always includes budget (20). All other weights total at most 85.
// To round to at least s, even a perfect remainder needs the ratio below.
export function budgetWindow(budget: number, score: number) {
  const ratio = 1 - ((100.5 - score) * 105) / 2000;
  if (ratio <= 0 || !Number.isSafeInteger(budget) || budget <= 0) return null;
  return { low: Math.floor(budget * ratio), high: Math.ceil(budget / ratio) };
}
