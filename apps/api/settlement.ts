import { z } from "zod";
import { route, id, page } from "./routes";
import { atomic, query, one, first, sql, notify, check, Row } from "./db";
import { enabled } from "./social";
import { departureTasks, divide } from "../../packages/contracts/ledger";
import { scope, totals } from "./periods";
async function bondStatus(t: Row): Promise<Row | null> {
  const b = await first(
    sql`select * from bond where period=${t.id} and not cancelled`,
  );
  if (!b) return null;
  const sums = await query(
    sql`select i,coalesce(sum(shares[i]) filter(where kind='Возврат'),0)::int refunded,coalesce(sum(shares[i]) filter(where kind='Удержание'),0)::int withheld from bond_event cross join generate_series(1,${t.people.length}::int) i where bid=${b.id} and state='Принято' group by i order by i`,
  );
  const remaining = b.contributions.map(
    (v: number, i: number) =>
      v - (sums[i]?.refunded ?? 0) - (sums[i]?.withheld ?? 0),
  );
  return { ...b, sums, remaining };
}
route("GET settlement", z.strictObject({ period: id, page }), async (d, u) =>
  atomic(async () => {
    const t = await scope(d.period, u.id),
      bond = await bondStatus(t);
    const history = bond
      ? await query(
          sql`select * from bond_event where bid=${bond.id} order by created desc,id limit 20 offset ${20 * d.page}`,
        )
      : [];
    const details = await query(sql`select person uid,
(select count(*)::int from work_item w where w.gid=${t.gid} and w.epoch=${t.epoch}::int and w.kind='Расходы' and w.state='Спорный' and (person=w.owner or person=any(w.participants))) disputed,
(select count(*)::int from occurrence o join routine r on r.id=o.series join module f on f.name=r.kind and f.enabled where r.period=${t.id} and o.owner=person and o.state='Запланировано') planned,
(select count(*)::int from work_item w join module f on f.name=w.kind and f.enabled where w.gid=${t.gid} and w.epoch=${t.epoch}::int and w.kind not in ('Расходы','Инвентарь') and w.owner=person and w.state in ('Открыто','В работе')) unfinished,
coalesce(sum(amount) filter(where state='Получено' and sender=person),0)::float sent,
coalesce(sum(amount) filter(where state='Получено' and recipient=person),0)::float received,
coalesce(sum(amount) filter(where state='Ожидает' and sender=person),0)::float outgoing,
coalesce(sum(amount) filter(where state='Ожидает' and recipient=person),0)::float incoming
from unnest(${t.people}::text[]) person left join repayment on period=${t.id} group by person`);
    const checklist = await query(
      sql`select task from departure_check where period=${t.id} and uid=${u.id}`,
    );
    const handover = await query(
      sql`select w.title,w.kind,w.owner,w.state from work_item w join module f on f.name=w.kind and f.enabled where w.gid=${t.gid} and w.epoch=${t.epoch}::int and (w.kind='Инвентарь' or (w.kind in ('Обязанности','Покупки') and w.state in ('Открыто','В работе'))) and w.state<>'Отменено' order by w.kind,w.created desc limit 31`,
    );
    return {
      checklist: checklist.map((r) => r.task),
      handover,
      people: t.people,
      bond,
      history,
      details,
      ...(await totals(t)),
    };
  }),
);
const cents = z.number().int().min(0).max(1e9);
route(
  "POST bond",
  z.strictObject({ period: id, contributions: z.record(id, cents) }),
  async (d, u) => {
    await enabled("Расходы");
    const t = await scope(d.period, u.id),
      values: number[] = t.people.map((p: string) => d.contributions[p]);
    check(
      !t.ended &&
        Object.keys(d.contributions).length === values.length &&
        values.every(Number.isInteger),
    );
    const total = values.reduce((a, b) => a + b, 0);
    check(total > 0 && total <= 1e9, "Проверьте сумму залога");
    const b = await one(
      sql`insert into bond(period,author,contributions) values(${t.id},${u.id},${values}::int[]) returning id`,
    );
    await notify(t.people, "Проверьте взнос в залог", "/group");
    return b;
  },
);
route(
  "POST bond/action",
  z.strictObject({
    id,
    action: z.enum([
      "Внесено",
      "Отменить",
      "Возврат",
      "Удержание",
      "Принято",
      "Отклонено",
    ]),
    event: id.optional(),
    amount: cents.optional(),
    reason: z.string().trim().max(300).default(""),
  }),
  async (d, u) => {
    await enabled("Расходы");
    const t = await one(
      sql`select t.* from tenure t join bond b on b.period=t.id where b.id=${d.id} and not cancelled and ${u.id}=any(t.people) for update of b`,
    );
    const b = await bondStatus(t);
    check(b && b.id === d.id);
    const ready = b.confirmed.length === t.people.length;
    if (d.action === "Внесено") {
      await one(
        sql`update bond set confirmed=array_append(confirmed,${u.id}) where id=${d.id} and not ${u.id}=any(confirmed) returning id`,
      );
    } else if (d.action === "Отменить") {
      check(!ready);
      await query(sql`update bond set cancelled=true where id=${d.id}`);
    } else if (d.action === "Возврат" || d.action === "Удержание") {
      check(
        ready &&
          d.amount &&
          d.amount <= b.remaining.reduce((a: number, c: number) => a + c, 0),
        "Проверьте остаток и подтверждения",
      );
      check(d.action !== "Удержание" || d.reason, "Нужна причина");
      const parts = divide(d.amount!, t.people.length, "Веса", b.remaining);
      check(parts);
      await query(
        sql`insert into bond_event(bid,author,kind,reason,shares,approved) values(${b.id},${u.id},${d.action},${d.reason},${parts}::int[],array[${u.id}]::text[])`,
      );
    } else {
      check(d.event);
      const event = await one(
        sql`select * from bond_event where bid=${b.id} and id=${d.event} and state='Предложено' for update`,
      );
      if (d.action === "Принято") {
        check(!event.approved.includes(u.id));
        event.approved.push(u.id);
      }
      const state =
        d.action === "Отклонено" || event.approved.length === t.people.length
          ? d.action
          : "Предложено";
      await query(
        sql`update bond_event set approved=${event.approved}::text[],state=${state},resolved_by=${state === "Предложено" ? null : u.id} where id=${event.id}`,
      );
    }
    await notify(
      t.people.filter((p: string) => p !== u.id),
      "Обновлён учёт залога",
      "/group",
    );
  },
);

route(
  "POST settlement/check",
  z.strictObject({
    period: id,
    task: z.enum(departureTasks),
    done: z.boolean(),
  }),
  async (d, u) => {
    await scope(d.period, u.id);
    await query(
      d.done
        ? sql`insert into departure_check values(${d.period},${u.id},${d.task}) on conflict do nothing`
        : sql`delete from departure_check where period=${d.period} and uid=${u.id} and task=${d.task}`,
    );
  },
);
