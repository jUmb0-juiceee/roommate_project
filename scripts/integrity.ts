import { db, query, sql } from "../apps/api/db";
import { readdir } from "node:fs/promises";
async function run() {
  const issues = await query<{ rule: string; violations: number }>(sql`
 select 'expense_split' as rule,count(*)::int violations from work_item w
 where kind='Расходы' and (cardinality(participants)=0 or (shares is not null and
 (cardinality(shares)<>cardinality(participants) or (select sum(x) from unnest(shares)x)<>amount)))
 union all select 'period_payment', count(*)::int from repayment r join tenure t on t.id=r.period
 where r.sender=r.recipient or r.amount<=0 or not (array[r.sender,r.recipient]<@t.people)
 union all select 'deposit_members',count(*)::int from bond b join tenure t on t.id=b.period
 where cardinality(contributions)<>cardinality(people)
 union all select 'deposit_excess',count(*)::int from bond b cross join lateral generate_subscripts(b.contributions,1) i
 where (select sum(e.shares[i]) from bond_event e where e.bid=b.id and e.state='Принято')>b.contributions[i]
 union all select 'leader_missing',count(*)::int from team t where not exists(select from member m where m.gid=t.id and m.uid=t.leader)
 union all select 'budget_drift',count(*)::int from account where state='Активна' and status='active' and (profile->>'budget') is distinct from budget::text`);
  if (process.argv.includes("--media")) {
    const files = new Set(await readdir("media"));
    const ids = await query<{ id: string }>(sql`select id from asset`);
    let missing = 0;
    for (const { id } of ids) if (!files.delete(id)) missing++;
    issues.push(
      { rule: "missing_file", violations: missing },
      { rule: "untracked_file", violations: files.size },
    );
  }
  console.table(issues);
  if (issues.some((i) => i.violations)) process.exitCode = 1;
}
run().finally(() => db.$disconnect());
