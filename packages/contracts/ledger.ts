export const categories = [
  "Аренда",
  "Коммунальные услуги",
  "Интернет",
  "Продукты",
  "Бытовые товары",
  "Мебель",
  "Техника",
  "Ремонт",
  "Транспорт",
  "Переезд",
  "Залог",
  "Прочее",
] as const;
export const modes = ["Поровну", "Проценты", "Суммы", "Веса"] as const;
export function divide(
  amount: number,
  n: number,
  mode: string,
  values: number[],
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > 1e9 ||
    n < 1 ||
    n > 3
  )
    return null;
  const v = mode === "Поровну" ? Array<number>(n).fill(1) : values;
  if (v.length !== n || v.some((x) => !Number.isInteger(x) || x < 0 || x > 1e9))
    return null;
  const total = v.reduce((a, b) => a + b, 0);
  if (
    !total ||
    (mode === "Проценты" && total !== 10000) ||
    (mode === "Суммы" && total !== amount)
  )
    return null;
  const d = BigInt(total),
    nums = v.map((x) => BigInt(x) * BigInt(amount)),
    out = nums.map((x) => Number(x / d));
  const order = nums
    .map((x, i) => ({ i, r: Number(x % d) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (let j = 0, left = amount - out.reduce((a, b) => a + b, 0); j < left;) {
    out[order[j++].i]++;
  }
  return out;
}

export function csvReport(rows: (string | number)[][]) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((raw) => {
            const v = String(raw),
              safe =
                typeof raw === "string" && /^[\s\p{Cc}]*[=+@-]/u.test(v)
                  ? "'" + v
                  : v;
            return '"' + safe.replaceAll('"', '""') + '"';
          })
          .join(";"),
      )
      .join("\r\n")
  );
}

export const departureTasks = [
  "Сверить расходы и спорные записи",
  "Проверить переводы и залог",
  "Передать обязанности и регулярные платежи",
  "Завершить покупки",
  "Разделить общие вещи и забрать личные",
  "Передать ключи",
  "Сохранить отчёт",
] as const;
