import { randomUUID } from "node:crypto";
import { afterCommit, one, query, sql } from "./db";
import {
  productEvent,
  type ProductName,
  funnelSteps,
  privacyInput,
  funnelInput,
} from "../../packages/contracts/analytics";
import { route, empty } from "./routes";

export function analyticsOptions(env: NodeJS.ProcessEnv) {
  const days = Number(env.ANALYTICS_RETENTION_DAYS ?? 90);
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365 ||
    !["true", "false", undefined].includes(env.PRODUCT_ANALYTICS)
  )
    throw Error("Invalid analytics configuration");
  const environment =
    env.APP_ENV === "test"
      ? "test"
      : env.DEMO_MODE === "true"
        ? "demo"
        : env.APP_ENV === "production"
          ? "production"
          : "development";
  return { days, environment, enabled: env.PRODUCT_ANALYTICS === "true" };
}
const options = analyticsOptions(process.env);
export const delivery = { stored: 0, skipped: 0, failed: 0 };
export function track(
  uid: string,
  name: ProductName,
  operation: string = randomUUID(),
) {
  if (!options.enabled) return;
  const occurred = new Date();
  afterCommit(async () => {
    try {
      const event = productEvent.parse({ name, version: 1, properties: {} });
      // Lock the account before resolving the subject. Opt-out/deletion uses the same lock.
      const rows = await query<{ id: bigint }>(sql`with eligible as (
 select id from account where id=${uid} and status='active' and not analytics_opt_out for update
 ), subject as (
 insert into product_actor(uid) select id from eligible
 on conflict(uid) do update set uid=excluded.uid returning id
 )
 insert into product_event(actor,name,operation,version,environment,occurred)
 select id,${event.name},${operation}::uuid,${event.version}::int,${options.environment},${occurred} from subject
 on conflict(actor,name,operation) do nothing returning id`);
      if (rows.length) delivery.stored++;
      else delivery.skipped++;
    } catch {
      delivery.failed++;
      console.error(JSON.stringify({ event: "product_event_failed" }));
    }
  });
}
export async function expireEvents() {
  await query(
    sql`delete from product_event where id in(select id from product_event where recorded<now()-${options.days}::int*interval '1 day' order by recorded limit 5000)`,
  );
  await query(
    sql`delete from product_actor where uid in (select a.uid from product_actor a where not exists(select from product_event e where e.actor=a.id) limit 1000 for update skip locked)`,
  );
}
route("GET privacy/analytics", empty, async (_, u) =>
  one(
    sql`select analytics_opt_out "optOut",${options.enabled}::boolean enabled from account where id=${u.id}`,
  ),
);
route("POST privacy/analytics", privacyInput, async ({ optOut }, u) => {
  await query(
    sql`update account set analytics_opt_out=${optOut} where id=${u.id}`,
  );
  if (optOut) await query(sql`delete from product_actor where uid=${u.id}`);
  return { enabled: options.enabled, optOut };
});

export async function funnel(from: string, to: string, days: number) {
  const { environment, enabled } = options;
  if (!enabled) return { environment, enabled, steps: [] };
  const steps = await query<{ name: string; users: number }>(sql`
 with recursive stages as (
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
 select s.name,count(w.actor)::int users from stages s left join walk w on w.ord=s.ord group by s.ord,s.name order by s.ord`);
  return { enabled, environment, steps };
}
route(
  "GET admin/product-funnel",
  funnelInput,
  ({ from, to, days }) => funnel(from, to, days),
  "admin",
);
