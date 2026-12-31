import { test, expect } from "vitest";
import { match } from "../../apps/api/matching";
import { match as reference } from "../reference/matching";
import { budgetWindow } from "../../apps/api/ranking";
import { assessThird, summary, fitsThird } from "../../apps/api/group-policy";
import { balance } from "../../apps/api/balance";
import { available, terminal } from "../../apps/api/viewing-policy";
import { persona } from "../helpers";

const base = { ...persona, districts: ["Центр"], size: "2 или 3" };
const member = (profile: typeof base, id = "one") => ({
  id,
  name: id,
  profile,
});
const pair = [member(base), member(base, "two")];
test("seed 818: match symmetry, reference, finite scores and safe pruning over 12000 pairs", () => {
  let seed = 818;
  function next(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  function person() {
    const budget = 1 + next(10000000);
    return {
      ...base,
      budget,
      clean: ["1", "2", "3", undefined][next(4)],
      guests: ["Гибкий", "2", undefined][next(3)],
      min: 1 + next(10),
      max: 11 + next(20),
      social: ["Редко", "Часто"][next(2)],
      hidden: next(3) ? [] : ["social"],
      districts: next(4) ? ["А", "Б"] : [],
      noiseRule: ["Неважно", "Строго", "Желательно"][next(3)],
      noise: String(next(3) + 1),
      pet: next(8) ? "Нет" : "Да",
      startdate: "2030-01-" + String(next(27) + 1).padStart(2, "0"),
    };
  }
  let accepted = 0;
  for (let i = 0; i < 12000; i++) {
    const a = person(),
      b = person(),
      result = match(a, b);
    if (
      JSON.stringify(result) !== JSON.stringify(reference(a, b)) ||
      JSON.stringify(result) !== JSON.stringify(match(b, a))
    )
      throw Error("seed 818 pair " + i);
    if (!result) continue;
    accepted++;
    const score = result.score!;
    if (!Number.isInteger(score) || score < 0 || score > 100)
      throw Error("score " + i);
    const w = budgetWindow(a.budget, score);
    if (w && (b.budget < w.low || b.budget > w.high))
      throw Error("lost tie " + i);
  }
  expect(accepted).toBeGreaterThan(3000);
  expect(accepted).toBeLessThan(12000);
});
test("ideal remainder, every budget boundary and both sides of rounding ties", () => {
  for (const a of [1, 2, 2000, 4000, 9999999, 10000000])
    for (let s = 81; s <= 100; s++) {
      const w = budgetWindow(a, s);
      if (!w) continue;
      for (const b of [
        w.low - 1,
        w.low,
        w.low + 1,
        w.high - 1,
        w.high,
        w.high + 1,
      ]) {
        if (b < 1 || b > 10000000) continue;
        const profile = { ...base, social: "Часто" };
        const score = match(
          { ...profile, budget: a },
          { ...profile, budget: b },
        )!.score!;
        if (score >= s) expect(b >= w.low && b <= w.high).toBe(true);
      }
    }
});
test.each([0, -1, NaN, Infinity, 1.2])(
  "invalid budget %s does not prune",
  (b) => expect(budgetWindow(b, 99)).toBeNull(),
);
test("hidden social field and absent preferences do not change score", () => {
  const a = { ...base, social: "Да", hidden: ["social"] };
  expect(match(a, { ...base, social: "Нет" })).toEqual(match(base, base));
});
test.each([
  { size: "2" },
  { budget: 0 },
  { districts: ["Юг"] },
  { pet: "Да" },
  { smoke: "Да" },
  { city: "Москва" },
  { min: 15, max: 18 },
  { startdate: "2031-02-01", enddate: "2031-03-01" },
])("third rejected %j", (delta) => {
  const c = { ...base, ...delta };
  expect(assessThird(pair)(c)).toBeNull();
  expect(fitsThird(pair, c)).toBe(false);
});
test("third must fit both members and already incompatible pairs fail", () => {
  const c = { ...base, budget: 32000 };
  expect(assessThird(pair)(c)).toEqual([
    match(base, c)?.score,
    match(base, c)?.score,
  ]);
  for (const delta of [{ size: "2" }, { city: "Москва" }])
    expect(
      assessThird([pair[0], member({ ...base, ...delta })])(base),
    ).toBeNull();
});
test("group intersection and soft preferences preserve limits", () => {
  const value = summary([
    pair[0],
    member({
      ...base,
      min: 7,
      max: 10,
      budget: 35000,
      basis: "Аренда",
      districts: ["Центр", "Юг"],
    }),
  ]);
  expect(value).toMatchObject({
    budget: 80000,
    uncertain: true,
    min: 7,
    max: 10,
    conflict: false,
    districts: ["Центр"],
  });
  expect(
    summary([
      pair[0],
      member({ ...base, districtRule: "Желательно", districts: ["Юг"] }),
    ]).conflict,
  ).toBe(false);
});
test.each([
  { budget: 0 },
  { districts: ["Юг"] },
  { city: "Москва" },
  { size: "2" },
])("summary detects conflict %j", (delta) =>
  expect(summary([...pair, member({ ...base, ...delta })]).conflict).toBe(true),
);

const request = {
  owner: "o",
  uid: "a",
  live: true,
  approvals: [],
  done: false,
  slot: new Date(Date.now() + 3600000),
};
test.each(terminal)("no actions once terminal %s", (state) =>
  expect(available({ ...request, state, done: true }, "a")).toEqual([]),
);
test.each<[string, string, string[]]>([
  ["Согласование", "a", ["Отозвать", "Согласовать"]],
  ["Отправлена", "o", ["Обсудить", "Отклонить"]],
  ["Отправлена", "b", ["Отозвать"]],
  ["Обсуждение", "a", ["Отозвать", "Предложить время"]],
  ["Обсуждение", "b", ["Отозвать"]],
  ["Предложено время", "b", ["Отозвать", "Подтвердить", "Перенести"]],
  ["Просмотр подтверждён", "a", ["Отменить", "Перенести"]],
  ["Посмотрели", "o", ["Заселились", "Без сделки"]],
])("action list %s for %s", (state, uid, actions) =>
  expect(available({ ...request, state }, uid)).toEqual(actions),
);
test("approval, stale slot, closed listing", () => {
  const proposal = { ...request, state: "Предложено время" };
  for (const delta of [
    { approvals: ["a"] },
    { slot: new Date(0) },
    { live: false },
  ])
    expect(available({ ...proposal, ...delta }, "a")).not.toContain(
      "Подтвердить",
    );
  expect(
    available(
      { ...proposal, approvals: ["a"], proposals: ["x", "y"], proposer: "o" },
      "a",
    ),
  ).toContain("Подтвердить");
  expect(
    available(
      {
        ...proposal,
        state: "Просмотр подтверждён",
        slot: new Date(0),
        live: false,
      },
      "a",
    ),
  ).toEqual(["Посмотрели", "Отменить"]);
});
const item = { owner: "a", amount: 10, participants: ["a", "b"] };
test.each([
  { owner: "x" },
  { participants: ["x"] },
  { participants: [] },
  { amount: -1 },
  { amount: 1.2 },
  { amount: 2n ** 60n },
  { shares: [2, 3] },
])("invalid expense rejected %#", (delta) =>
  expect(() => balance(["a", "b"], [{ ...item, ...delta }])).toThrow(),
);
test("overflow across entries rejected", () =>
  expect(() =>
    balance(["a", "b"], [item, { ...item, amount: Number.MAX_SAFE_INTEGER }]),
  ).toThrow());
test("one cent and partial reimbursement conserve balances", () => {
  const rows = [
    { ...item, amount: 11 },
    { owner: "b", amount: 2, participants: ["a"], payment: true },
  ];
  expect(balance(["a", "b"], rows).transfers).toEqual([
    { from: "b", to: "a", amount: 3 },
  ]);
});

test.each([
  { shares: [-1, 11] },
  { shares: [10, 0, 1] },
  { shares: [5] },
  { participants: ["b", "b"] },
  { payment: true },
  { payment: true, participants: ["a"] },
])("inconsistent but net-zero entry must fail %#", (delta) => {
  expect(() => balance(["a", "b"], [{ ...item, ...delta }])).toThrow();
});
test("duplicate member cannot represent two seats", () =>
  expect(() => balance(["a", "a"], [])).toThrow());

test.each([-1, 101, NaN, Infinity, 99.5])(
  "unknown threshold %s falls back to full search",
  (s) => expect(budgetWindow(50000, s)).toBeNull(),
);
