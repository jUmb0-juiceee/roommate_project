// Hundredths of a percent. Allocate residual kopecks by largest remainder.
export function distribute(amount: number, rates: number[]) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    rates.length < 1 ||
    rates.some((x) => !Number.isInteger(x) || x < 0 || x > 10000) ||
    rates.reduce((a, b) => a + b, 0) !== 10000
  )
    throw Error("Сумма по каждой строке должна быть 100%");
  const numerators = rates.map((x) => BigInt(amount) * BigInt(x));
  const result = numerators.map((x) => Number(x / BigInt(10000)));
  const order = numerators
    .map((x, i) => ({ i, rest: Number(x % BigInt(10000)) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  const rest = amount - result.reduce((a, b) => a + b, 0);
  for (let j = 0; j < rest; j++) result[order[j].i]++;
  return result;
}
