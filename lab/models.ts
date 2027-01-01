import { z } from "zod";
import { complete } from "../packages/contracts";
import { divide, modes } from "../packages/contracts/ledger";
import { balance } from "../apps/api/balance";
import { evaluateMatch, match } from "../apps/api/matching";
import { summary, assessThird } from "../apps/api/group-policy";
import { weights } from "../apps/api/ranking";
import { funnelQuery } from "../apps/api/funnel";
import { query, sql } from "../apps/api/db";
import {
  funnelInput,
  productNames,
  funnelSteps,
} from "../packages/contracts/analytics";
const coefficient = z.number().finite().min(0).max(100);
export const tuning = z.strictObject({
  budget: coefficient,
  districts: coefficient,
  dates: coefficient,
  sleep: coefficient,
  clean: coefficient,
  visitors: coefficient,
  social: coefficient,
  tolerance: coefficient,
});
const matchInput = z.strictObject({
  source: complete,
  candidates: z.array(complete).min(1).max(20),
  experiment: tuning,
});
export function compare(input: unknown) {
  const { source, candidates, experiment } = matchInput.parse(input);
  const rows = candidates.map((p, i) => {
    let reason = "";
    const original = match(source, p);
    const modified = evaluateMatch(source, p, experiment, (x) => {
      reason = x;
    });
    return {
      index: i,
      name: p.name,
      original: original?.score ?? null,
      modified: modified?.score ?? null,
      breakdown: original?.breakdown ?? {},
      reason,
    };
  });
  function rank(key: "original" | "modified") {
    return rows
      .filter((r) => r[key] != null)
      .sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0) || a.index - b.index);
  }
  const before = rank("original"),
    after = rank("modified");
  const team = [source, ...candidates.slice(0, 2)].map((profile, i) => ({
    profile,
    id: String(i),
    name: profile.name,
  }));
  const scores = candidates[1]
    ? assessThird(team.slice(0, 2))(candidates[1])
    : null;
  return {
    rows: rows.map((r) => ({
      ...r,
      prior: before.indexOf(r) + 1,
      current: after.indexOf(r) + 1,
    })),
    group: summary(team),
    pair: summary(team.slice(0, 2)),
    scores,
    third: scores ? Math.min(...scores) : null,
    weights,
  };
}
const expense = z.strictObject({
  owner: z.string(),
  participants: z.array(z.string()).min(1).max(3),
  amount: z.int().positive().max(1e9),
  mode: z.enum(modes),
  values: z.array(z.int().nonnegative()).max(3),
});
export function finance(input: unknown) {
  const { members, rows, payments } = z
    .strictObject({
      members: z.array(z.string().trim().min(1).max(60)).min(2).max(3),
      rows: z.array(expense).max(100),
      payments: z
        .array(
          z.strictObject({
            from: z.string(),
            to: z.string(),
            amount: z.int().positive(),
          }),
        )
        .max(100),
    })
    .parse(input);
  const expenses = rows.map((r) => {
    const shares = divide(r.amount, r.participants.length, r.mode, r.values);
    if (!shares) throw Error("Invalid shares");
    return { ...r, shares };
  });
  const original = balance(members, expenses);
  const result = balance(members, [
    ...expenses,
    ...payments.map((t) => ({
      owner: t.from,
      participants: [t.to],
      amount: t.amount,
      payment: true,
    })),
  ]);
  return { expenses, original, result };
}
export const synthetic = Array.from({ length: 24 }, (_, i) => {
  const start = Date.UTC(2026, 0, i < 12 ? 1 : 15, 10);
  const steps = [...funnelSteps, ...productNames.slice(5)];
  return steps
    .slice(0, 1 + (i % 9))
    .map((name, j) => ({
      actor: i,
      name,
      occurred: new Date(start + j * 3600000 * (1 + (i % 6))).toISOString(),
    }));
})
  .flat()
  .map((row, i) => ({ ...row, id: i + 1, environment: "lab" }));
export async function report(input: unknown) {
  const { from, to, days, steps } = funnelInput
    .safeExtend({
      steps: z
        .array(z.enum(productNames))
        .min(1)
        .max(9)
        .refine((a) => new Set(a).size === a.length),
    })
    .parse(input);
  const source = sql`product_event as (select * from jsonb_to_recordset(${JSON.stringify(synthetic)}::jsonb) as e(id int,actor int,name text,occurred timestamptz,environment text)),`;
  const data = await query<{ name: string; users: number }>(
    funnelQuery(from, to, days, "lab", steps, source),
  );
  return data.map((d) => ({
    ...d,
    events: synthetic.filter(
      (x) =>
        x.name === d.name &&
        x.occurred.slice(0, 10) >= from &&
        x.occurred.slice(0, 10) <= to,
    ).length,
  }));
}
