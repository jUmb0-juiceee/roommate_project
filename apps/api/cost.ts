import type { Row } from "./db";
export function cost(l: Row, n: number, profiles: Row[] = [], plan?: Row) {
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
    rent +
    100 *
      ((l.external || d.utilities === "Отдельно" ? d.utility : 0) + d.regular);
  const entry = monthly + commission + 100 * ((d.deposit || 0) + d.once);
  const monthlyUnknown = d.utilities === "Неизвестно";
  const entryUnknown =
    monthlyUnknown ||
    (l.external && l.ext.once == null) ||
    d.deposit == null ||
    d.deposit === "" ||
    d.fee === "Неизвестно";
  const split = (v: number) =>
    Array.from({ length: n }, (_, i) => Math.floor(v / n) + Number(i < v % n));
  const agreed =
    !!plan &&
    profiles.length === n &&
    profiles.every((p) => plan.approvals.includes(p.id)) &&
    plan.revision === l.revision;
  const shares = agreed
    ? profiles.map((p) => Number(plan!.shares[p.id]))
    : split(monthly);
  const extra =
    agreed && plan!.extras
      ? profiles.map((p) => Number(plan!.extras[p.id]))
      : split(entry - monthly);
  const initial = shares.map((s, i) => s + extra[i]);
  const conflicts = profiles.length > 1 ? housingConflicts(l, profiles) : [];
  const reasons = profiles.flatMap((p, i) => {
    const messages: string[] = [];
    if (
      p.districtRule === "Желательно" &&
      p.districts?.length &&
      !p.districts.includes(l.district)
    )
      messages.push(p.name + " · другой предпочтительный район");
    if (shares[i] > p.budget * 100)
      messages.push(p.name + " · превышен месячный бюджет");
    if (p.entry !== "" && p.entry != null && initial[i] > p.entry * 100)
      messages.push(p.name + " · превышен бюджет въезда");
    return messages;
  });
  if (monthlyUnknown) reasons.push("Неизвестны КУ");
  if (
    l.external &&
    (!l.ext.capacity ||
      !l.ext.kind ||
      !l.available ||
      !d.months ||
      !d.sharing ||
      l.ext.availability !== "Доступно")
  )
    reasons.push("Уточните вместимость, тип, условия и актуальность");
  if (entryUnknown) reasons.push("Уточните расходы при въезде");
  if (profiles.some((p) => p.basis !== "Все расходы" || !p.entry))
    reasons.push("Не все указали полный бюджет");
  if (profiles.length > 1 && d.sharing === "Уточнить")
    reasons.push("Нужно согласие на совместную аренду");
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
    conflicts,
    reasons,
    extra,
    agreed,
    customPending: !!plan && !agreed,
    fit: conflicts.length
      ? "Не подходит"
      : over
        ? "Выше бюджета"
        : reasons.length > 0 ||
            entryUnknown ||
            profiles.some((p) => p.basis !== "Все расходы" || !p.entry)
          ? "Нужно уточнить"
          : profiles.length
            ? "В пределах бюджета"
            : "",
  };
}

export function housingConflicts(l: Row, ps: Row[]) {
  const errors: string[] = [];
  const limits = ps[0]?.groupLimits;
  if (limits?.district && limits.district !== l.district)
    errors.push("Вне согласованного района");
  if (
    limits &&
    ps.length <= l.capacity &&
    cost(l, ps.length).monthly > limits.max * 100
  )
    errors.push("Выше согласованного лимита группы");
  if (l.capacity < ps.length) errors.push("Недостаточно мест");
  if (l.details.sharing === "Нет") errors.push("Совместная аренда запрещена");
  if (
    ps.some(
      (p) =>
        p.city !== l.city ||
        (p.districtRule === "Строго" &&
          p.districts?.length &&
          !p.districts.includes(l.district)),
    )
  )
    errors.push("Район вне обязательных условий");
  if (ps.some((p) => p.enddate < l.available || p.max < l.details.months))
    errors.push("Дата или срок не подходят");
  if (ps.some((p) => !p.size?.includes(String(ps.length))))
    errors.push("Не согласован размер группы");
  if (ps.some((p) => p.pet === "Да") && l.details.pet === "Нет")
    errors.push("Нельзя с питомцами");
  if (ps.some((p) => p.smoke === "Да") && l.details.smoke === "Нет")
    errors.push("Курение запрещено");
  return errors;
}
