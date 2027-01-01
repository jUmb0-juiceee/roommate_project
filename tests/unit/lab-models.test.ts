import { it, expect } from "vitest";
import { compare, finance, synthetic } from "../../lab/models";
import { weights } from "../../apps/api/ranking";
import { match } from "../../apps/api/matching";
import { summary, assessThird } from "../../apps/api/group-policy";
import { persona } from "../helpers";
const a = persona,
  b = { ...persona, name: "Анна", budget: 39000 },
  c = { ...persona, name: "Вика", budget: 39000 };
const run = (
  experiment: Record<string, number>,
  candidates: object[] = [b, c],
) => compare({ source: a, candidates, experiment });
it("reports real scores, tied ranks and actual group requirements", () => {
  const r = run(weights);
  expect(r.rows[0].original).toBe(match(a, b)?.score);
  expect(r.rows[0].breakdown).toEqual(match(a, b)?.breakdown);
  expect(r.rows[0].breakdown).not.toHaveProperty("Общение");
  expect(r.rows.map((x) => x.current)).toEqual([1, 2]);
  const team = [a, b, c].map((profile, i) => ({
    profile,
    id: String(i),
    name: profile.name,
  }));
  expect(r.group).toEqual(summary(team));
  expect(r.scores).toEqual(assessThird(team.slice(0, 2))(c));
});
it("weights isolated at zero, maximum and invalid limits", () => {
  const before = { ...weights };
  const zero = Object.fromEntries(Object.keys(weights).map((k) => [k, 0]));
  expect(run(zero).rows[0].modified).toBeNull();
  expect(run({ ...zero, budget: 100 }).rows[0].modified).toBe(87);
  for (const budget of [-1, 101, NaN, Infinity])
    expect(() => run({ ...weights, budget })).toThrow();
  expect(weights).toEqual(before);
});
it("incompatible districts remain excluded under experimental weights", () => {
  const result = run({ ...weights, districts: 0 }, [
    { ...b, districts: ["Другой"] },
  ]);
  expect(result.rows[0]).toMatchObject({
    original: null,
    modified: null,
    current: 0,
    reason: "Нет общего обязательного района",
  });
});
const expense = {
  owner: "А",
  amount: 101,
  participants: ["Б", "В"],
  mode: "Проценты",
  values: [5000, 5000],
};
const state = { members: ["А", "Б", "В"], rows: [expense], payments: [] };
it("lab allocates the last kopeck and applies partial reimbursement", () => {
  const r = finance({
    ...state,
    payments: [{ from: "Б", to: "А", amount: 50 }],
  });
  expect(r.expenses[0].shares).toEqual([51, 50]);
  expect(r.result.summary.map((s) => s.net)).toEqual([51, -1, -50]);
  expect(() =>
    finance({ ...state, rows: [{ ...expense, values: [0, 1] }] }),
  ).toThrow();
});
it("synthetic paths contain two cohorts and no identifiers from accounts", () => {
  expect(new Set(synthetic.map((x) => x.actor)).size).toBe(24);
  expect(
    new Set(
      synthetic
        .filter((x) => x.name === "user_registered")
        .map((x) => x.occurred),
    ).size,
  ).toBe(2);
  expect(synthetic.every((x) => x.environment === "lab")).toBe(true);
});
