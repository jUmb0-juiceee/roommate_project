import { weights as defaults } from "./ranking";
import { habits } from "../../packages/contracts";
import type { Row } from "./db";
const day = (d: string) => Date.parse(d) / 86400000;
function overlap(a: number, b: number, c: number, d: number) {
  return (
    (Math.min(b, d) - Math.max(a, c) + 1) /
    (Math.max(b, d) - Math.min(a, c) + 1)
  );
}
export function match(a: Row, b: Row) {
  return evaluateMatch(a, b, defaults);
}
export function evaluateMatch(
  a: Row,
  b: Row,
  weights: Readonly<Record<keyof typeof defaults, number>>,
  explain?: (reason: string) => void,
) {
  function reject(reason: string) {
    explain?.(reason);
    return null;
  }
  if (
    !a ||
    !b ||
    !a.city ||
    a.city !== b.city ||
    !a.budget ||
    !b.budget ||
    !a.size ||
    !b.size ||
    !["2", "3"].some((n) => a.size.includes(n) && b.size.includes(n)) ||
    (a.goal === "Подселение" && b.goal === "Подселение")
  )
    return reject(
      a?.city !== b?.city
        ? "Разные города"
        : a?.goal === "Подселение" && b?.goal === "Подселение"
          ? "Оба ищут подселение"
          : "Размер группы или обязательные поля",
    );
  const dates = overlap(
      day(a.startdate),
      day(a.enddate),
      day(b.startdate),
      day(b.enddate),
    ),
    terms = overlap(a.min, a.max, b.min, b.max);
  if (!(dates > 0 && terms > 0))
    return reject(dates <= 0 ? "Не совпадают даты" : "Не совпадают сроки");
  const common = a.districts.filter((d: string) =>
    b.districts.includes(d),
  ).length;
  const areas = a.districts.length && b.districts.length;
  if (
    areas &&
    !common &&
    a.districtRule === "Строго" &&
    b.districtRule === "Строго"
  )
    return reject("Нет общего обязательного района");
  const values: Record<string, number> = {};
  for (const h of habits) {
    const x = a[h],
      y = b[h],
      r = h + "Rule";
    if (
      [a[r], b[r]].includes("Строго") &&
      (!x || !y || (x !== y && ![x, y].includes("Гибкий")))
    )
      return reject(
        "Строгое условие · " +
          {
            sleep: "режим сна",
            clean: "чистота",
            noise: "шум",
            guests: "гости",
          }[h],
      );
    if (
      !x ||
      !y ||
      [a[r], b[r]].includes("Неважно") ||
      [x, y].includes("Гибкий")
    )
      continue;
    values[h] = h === "sleep" ? Number(x === y) : 1 - Math.abs(x - y) / 2;
  }
  const tolerances: number[] = [];
  for (const [x, y] of [
    [a, b],
    [b, a],
  ])
    for (const [fact, rule] of [
      ["pet", "pets"],
      ["smoke", "smoking"],
    ]) {
      if (x[rule] === "Нельзя" && y[fact] !== "Нет")
        return reject(
          fact === "pet" ? "Ограничение на питомцев" : "Ограничение на курение",
        );
      if (x[rule] && y[fact])
        tolerances.push(
          Number(!(y[fact] === "Да" && x[rule] === "Нежелательно")),
        );
    }
  const avg = (nums: number[]) => nums.reduce((s, n) => s + n, 0) / nums.length;
  const breakdown: Record<string, number> = {};
  let sum = 0,
    total = 0;
  function add(label: string, w: number, v: number) {
    if (!Number.isFinite(v)) return;
    sum += v * w;
    total += w;
    breakdown[label] = Math.round(100 * v);
  }
  add(
    "Бюджет",
    weights.budget,
    Math.min(a.budget, b.budget) / Math.max(a.budget, b.budget),
  );
  if (areas && ![a.districtRule, b.districtRule].includes("Неважно"))
    add(
      "Общие районы · " + common,
      weights.districts,
      common / new Set([...a.districts, ...b.districts]).size,
    );
  add("Пересечение дат и срока", weights.dates, (dates + terms) / 2);
  add("Режим сна", weights.sleep, values.sleep);
  add("Чистота", weights.clean, values.clean);
  add(
    "Гости и шум",
    weights.visitors,
    avg([values.guests, values.noise].filter(Number.isFinite)),
  );
  if (
    a.social &&
    b.social &&
    !a.hidden?.includes("social") &&
    !b.hidden?.includes("social")
  )
    add("Общение", weights.social, Number(a.social === b.social));
  add("Курение и питомцы", weights.tolerance, avg(tolerances));
  return { score: total ? Math.round((100 * sum) / total) : null, breakdown };
}
