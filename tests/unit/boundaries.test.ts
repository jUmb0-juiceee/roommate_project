import { it, expect } from "vitest";
import { persona } from "../helpers";
import { complete, socialLevels, rules } from "../../packages/contracts";
import {
  responseSchemas,
  repaymentInput,
  messageQuery,
} from "../../packages/contracts/api";
import { match } from "../../apps/api/matching";
import { match as reference } from "../reference/matching";
import { budgetWindow } from "../../apps/api/ranking";
import { balance } from "../../apps/api/balance";
import { distribute } from "../../packages/contracts/split";

it("seed 704: valid complete profiles preserve reference, budget bounds and breakdown", () => {
  let state = 704;
  const pick = (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * n) / 2 ** 32);
  };
  function profile() {
    return complete.parse({
      ...persona,
      clean: String(1 + pick(3)),
      guests: String(1 + pick(3)),
      social: socialLevels[pick(3)],
      hidden: pick(5) ? [] : ["social"],
      budget: 1 + pick(10000000),
      districts: pick(2) ? ["Невский"] : [],
      noiseRule: rules[pick(3)],
      sleep: ["Ранний", "Поздний", "Гибкий"][pick(3)],
      min: 1 + pick(8),
      max: 9 + pick(30),
      noise: String(1 + pick(3)),
    });
  }
  let hits = 0;
  for (let i = 0; i < 5000; i++) {
    const a = profile(),
      b = profile(),
      r = match(a, b);
    if (
      JSON.stringify(r) !== JSON.stringify(reference(a, b)) ||
      JSON.stringify(r) !== JSON.stringify(match(b, a))
    )
      throw Error("seed 704 pair " + i);
    if (!r) continue;
    if (
      Object.values(r.breakdown).some(
        (v) => !Number.isInteger(v) || v < 0 || v > 100,
      )
    )
      throw Error("breakdown " + i);
    if (r.score === null) throw Error("missing " + i);
    const window = budgetWindow(a.budget, r.score);
    if (window && (b.budget < window.low || b.budget > window.high))
      throw Error("pruning " + i);
    hits++;
  }
  expect(hits).toBeGreaterThan(3000);
  expect(hits).toBeLessThan(5000);
});
it.each([
  { budget: 0 },
  { budget: 10000001 },
  { low: 45001 },
  { min: 13 },
  { enddate: "2029-01-01" },
  { startdate: "2030-02-29" },
  { districts: ["a", "a"] },
  { clean: "4" },
  { guests: "Гибкий" },
  { social: "Нет" },
  { hidden: ["budget"] },
  { age: 17 },
  { size: "4" },
  { budget: 1.5 },
])("incomplete or inconsistent profile %j", (value) => {
  expect(complete.safeParse({ ...persona, ...value }).success).toBe(false);
});
it.each([
  { city: "Омск" },
  { sleep: "Поздний", sleepRule: "Строго" },
  { districts: ["Центральный"] },
  { smoke: "Да" },
  { pet: "Да" },
  { min: 13, max: 16 },
  { startdate: "2030-03-02", enddate: "2030-05-01" },
])("symmetric exclusion %j", (value) => {
  const a = complete.parse(persona),
    b = complete.parse({ ...persona, ...value });
  expect(match(a, b)).toBeNull();
  expect(match(b, a)).toBeNull();
});
it("settling the suggested transfers leaves no debt over 2000 weighted ledgers", () => {
  const members = ["a", "b", "c"];
  for (let i = 1; i <= 2000; i++) {
    const rows = members.map((owner, j) => {
      const amount = (i * (j + 7) * 101) % 100003,
        r = (i * 173 + j) % 10001,
        t = (i * 359) % (10001 - r);
      return {
        owner,
        participants: members,
        amount,
        shares: distribute(amount, [r, t, 10000 - r - t]),
      };
    });
    const { transfers } = balance(members, rows);
    const after = balance(members, [
      ...rows,
      ...transfers.map((t) => ({
        owner: t.from,
        participants: [t.to],
        amount: t.amount,
        payment: true,
      })),
    ]);
    if (
      after.transfers.length ||
      after.summary.some((x) => x.net !== 0) ||
      transfers.some((t) => t.amount <= 0 || t.from === t.to)
    )
      throw Error("ledger " + i);
  }
});
const id = crypto.randomUUID();
it.each([
  { amount: 0 },
  { amount: -1 },
  { amount: 1.5 },
  { amount: 1e9 + 1 },
  { amount: "5" },
  { nonce: "x" },
  { sender: id },
  { recipient: null },
])("repayment rejects %j", (value) => {
  expect(
    repaymentInput.safeParse({
      amount: 1,
      recipient: id,
      nonce: id,
      period: id,
      ...value,
    }).success,
  ).toBe(false);
});
it.each([
  { since: -1 },
  { before: 1.4 },
  { lowest: "abc" },
  { uid: id },
  { id: "bad" },
])("cursor rejects %j", (value) => {
  expect(messageQuery.safeParse({ id, ...value }).success).toBe(false);
});
it.each(["token", "hash", "email", "uid", "cookie"])(
  "session never returns %s",
  (key) => {
    const s = {
      id,
      created: new Date().toISOString(),
      expires: new Date().toISOString(),
      current_session: true,
    };
    const schema = responseSchemas["GET sessions"];
    expect(schema.safeParse([s]).success).toBe(true);
    expect(schema.safeParse([{ ...s, [key]: "x" }]).success).toBe(false);
  },
);
