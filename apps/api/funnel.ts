import { sql } from "./db";
import type { Prisma } from "@prisma/client";
import type { ProductName } from "../../packages/contracts/analytics";
export function funnelQuery(
  from: string,
  to: string,
  days: number,
  environment: string,
  funnelSteps: readonly ProductName[],
  source: Prisma.Sql = sql``,
) {
  return sql`
 with recursive ${source} stages as (
 select name,ord from unnest(${[...funnelSteps]}::text[]) with ordinality as s(name,ord)
 ), progress(actor,ord,occurred,id,deadline) as (
 select distinct on (e.actor) e.actor,s.ord,e.occurred,e.id,e.occurred+${days}::int*interval '24 hours'
 from stages s join product_event e on e.name=s.name and e.environment=${environment}
 where s.ord=1 and e.occurred>=(${from}::date::timestamp at time zone 'UTC')
 and e.occurred<((${to}::date+1)::timestamp at time zone 'UTC')
 order by e.actor,e.occurred,e.id
 ), walk as (
 select * from progress
 union all
 select w.actor,s.ord,n.occurred,n.id,w.deadline from walk w join stages s on s.ord=w.ord+1
 cross join lateral (select e.occurred,e.id from product_event e
 where e.actor=w.actor and e.environment=${environment} and e.name=s.name
 and (e.occurred,e.id)>(w.occurred,w.id) and e.occurred<w.deadline
 order by e.occurred,e.id limit 1)n
 )
 select s.name,count(w.actor)::int users from stages s left join walk w on w.ord=s.ord group by s.ord,s.name order by s.ord`;
}
