import type { Row } from "./db";
export function cost(l: Row, n: number, profiles: Row[] = []) {
  if (!Number.isInteger(n) || n < 1 || n > l.capacity || n > 3)
    throw new RangeError("Вместимость");
  const d = l.details;
  const rent = l.rent * 100 * (l.kind === "Место" ? n : 1);
  const commission =
    d.fee === "Процент"
      ? Math.round((rent * d.amount) / 100)
      : d.fee === "Сумма"
        ? 100 * d.amount
        : 0;
  const monthly =
    rent + 100 * ((d.utilities === "Отдельно" ? d.utility : 0) + d.regular);
  const entry = monthly + commission + 100 * ((d.deposit || 0) + d.once);
  const monthlyUnknown = d.utilities === "Неизвестно";
  const entryUnknown =
    monthlyUnknown ||
    d.deposit == null ||
    d.deposit === "" ||
    d.fee === "Неизвестно";
  const split = (v: number) =>
    Array.from({ length: n }, (_, i) => Math.floor(v / n) + Number(i < v % n));
  const shares = split(monthly),
    initial = split(entry);
  const over = profiles.some(
    (p, i) =>
      shares[i] > p.budget * 100 ||
      (p.entry !== "" && p.entry != null && initial[i] > p.entry * 100),
  );
  return {
    n,
    rent,
    monthly,
    entry,
    commission,
    shares,
    initial,
    monthlyUnknown,
    entryUnknown,
    fit: over
      ? "Выше бюджета"
      : entryUnknown ||
          profiles.some((p) => p.basis !== "Все расходы" || !p.entry)
        ? "Нужно уточнить"
        : profiles.length
          ? "В пределах бюджета"
          : "",
  };
}
