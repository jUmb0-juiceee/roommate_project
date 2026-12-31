import type { Balance } from "../../packages/contracts/api";
export interface BalanceEntry {
  owner: string;
  amount: number | bigint;
  participants: string[];
  payment?: boolean;
  shares?: number[] | null;
}
export function balance(members: string[], rows: BalanceEntry[]): Balance {
  const summary = members.map((uid) => ({
    uid,
    paid: 0,
    share: 0,
    net: 0,
    settled: 0,
  }));
  function member(uid: string) {
    const m = summary.find((x) => x.uid === uid);
    if (!m) throw Error("Invalid period participant");
    return m;
  }
  for (const row of rows) {
    const payer = member(row.owner);
    const amount = Number(row.amount),
      n = row.participants.length;
    if (!Number.isSafeInteger(amount) || amount < 0 || !n)
      throw Error("Invalid ledger entry");
    if (row.payment) {
      payer.settled += amount;
      member(row.participants[0]).settled -= amount;
      continue;
    }
    payer.paid += amount;
    for (const [i, uid] of row.participants.entries())
      member(uid).share +=
        row.shares?.[i] ?? Math.floor(amount / n) + Number(i < amount % n);
  }
  for (const s of summary) s.net = s.paid - s.share + s.settled;
  if (
    summary.some(
      (s) => ![s.paid, s.share, s.settled, s.net].every(Number.isSafeInteger),
    ) ||
    summary.reduce((sum, s) => sum + s.net, 0) !== 0
  )
    throw Error("Unbalanced ledger");
  const pending = summary.map((x) => ({ ...x })),
    transfers = [];
  for (const a of pending)
    for (const b of pending)
      if (a.net < 0 && b.net > 0) {
        const amount = Math.min(-a.net, b.net);
        transfers.push({ from: a.uid, to: b.uid, amount });
        a.net += amount;
        b.net -= amount;
      }
  return { summary, transfers };
}
