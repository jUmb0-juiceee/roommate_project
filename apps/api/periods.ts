import { sql, query, one } from "./db";
import { balance, BalanceEntry } from "./balance";
interface Period {
  id: string;
  gid: string;
  epoch: number;
  people: string[];
  ended: Date | null;
}
export async function scope(period: string, uid: string) {
  return one<Period>(
    sql`select * from tenure where id=${period} and ${uid}=any(people)`,
  );
}
export function totals(t: Period) {
  return periodBalance(t.gid, t.epoch, t.people);
}
export async function periodBalance(
  gid: string,
  epoch: number,
  members: string[],
) {
  // Aggregate per payer and beneficiary, rounding each individual receipt first.
  const rows =
    await query<BalanceEntry>(sql`select w.owner,array[p.uid] participants,sum(coalesce(w.shares[p.i::int],w.amount/cardinality(w.participants)+(p.i<=w.amount%cardinality(w.participants))::int))::bigint amount,false payment
 from work_item w cross join lateral unnest(w.participants) with ordinality p(uid,i)
 where w.gid=${gid} and w.epoch=${epoch}::int and w.kind='Расходы' and w.state='Открыто' group by w.owner,p.uid
 union all select sender,array[recipient],sum(amount)::bigint,true from repayment r join tenure t on t.id=r.period where t.gid=${gid} and t.epoch=${epoch}::int and state='Получено' group by sender,recipient`);
  return balance(members, rows);
}
