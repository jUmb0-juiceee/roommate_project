import { z } from "zod";
import { query, one, check, sql, notify } from "./db";
import { route, id, page } from "./routes";
import { enabled } from "./social";
import { categories } from "../../packages/contracts/ledger";
const kind = z.enum(["Обязанности", "Расходы"]);
const frequency = z.enum(["Неделя", "Месяц", "Год"]);
const amount = z.number().int().min(0).max(1e9);
export function nextDue(start: string, frequency: string, n: number) {
  const date = new Date(start + "T00:00:00Z");
  if (frequency === "Неделя") date.setUTCDate(date.getUTCDate() + 7 * n);
  else {
    const day = date.getUTCDate();
    date.setUTCMonth(
      date.getUTCMonth() + (frequency === "Год" ? 12 : 1) * n + 1,
      0,
    );
    date.setUTCDate(Math.min(day, date.getUTCDate()));
  }
  return date.toISOString().slice(0, 10);
}
export async function generate(only?: string) {
  const templates = await query(
    sql`select r.*,begins::text anchor,next_due::text scheduled_on from routine r join tenure t on t.id=r.period join module f on f.name=r.kind where f.enabled and t.ended is null and not paused and (until_date is null or next_due<=until_date) and ${only ? sql`r.id=${only} and step=0` : sql`next_due<=current_date+7`} order by next_due limit 50 for update of r skip locked`,
  );
  for (const r of templates) {
    const owner = r.people[r.kind === "Расходы" ? 0 : r.step % r.people.length];
    await query(
      sql`insert into occurrence(series,scheduled,due,owner,amount) values(${r.id},${r.scheduled_on}::date,${r.scheduled_on}::date,${owner},${r.amount}::int) on conflict(series,scheduled) do nothing`,
    );
    await query(
      sql`update routine set step=step+1,next_due=${nextDue(r.anchor, r.frequency, r.step + 1)}::date where id=${r.id}`,
    );
  }
  const due = await query(
    sql`update occurrence o set reminded=true from routine r,tenure t,module f where o.id in(select id from occurrence where not reminded and state='Запланировано' and due<=current_date and series in(select s.id from routine s join tenure p on p.id=s.period join module f on f.name=s.kind where p.ended is null and f.enabled) order by due limit 100) and o.series=r.id and t.id=r.period and t.ended is null and f.name=r.kind and f.enabled and not o.reminded and o.state='Запланировано' and o.due<=current_date returning o.owner`,
  );
  for (const x of due)
    await notify([x.owner], "Наступил срок по расписанию", "/group");
}
route(
  "POST routines",
  z.strictObject({
    period: id,
    kind,
    title: z.string().trim().min(1).max(100),
    category: z.enum(categories),
    people: z.array(id).min(1).max(3),
    amount,
    begins: z.iso.date(),
    until: z.iso.date().optional(),
    frequency,
    nonce: id,
  }),
  async (d, u) => {
    await enabled(d.kind);
    const t = await one(
      sql`select * from tenure where id=${d.period} and ended is null and ${u.id}=any(people)`,
    );
    check(
      d.people.every((x) => t.people.includes(x)) &&
        new Set(d.people).size === d.people.length,
    );
    check(
      d.begins >= "2000-01-01" &&
        d.begins < "2200-01-01" &&
        (!d.until || d.until >= d.begins),
      "Проверьте даты",
    );
    const r =
      await one(sql`insert into routine(period,author,kind,title,category,people,amount,begins,until_date,frequency,next_due,nonce)
 values(${t.id},${u.id},${d.kind},${d.title},${d.category},${d.people}::text[],${d.kind === "Расходы" ? d.amount : 0}::int,${d.begins}::date,${d.until ?? null}::date,${d.frequency},${d.begins}::date,${d.nonce}) returning id`);
    await generate(r.id);
    return r;
  },
);
route(
  "GET routines",
  z.strictObject({ period: id, kind, page }),
  async (d, u) => {
    await enabled(d.kind);
    await one(
      sql`select id from tenure where id=${d.period} and ${u.id}=any(people)`,
    );
    const plans = await query(
      sql`select id,title,frequency,author,paused,people,category,amount,next_due::text,until_date::text from routine where period=${d.period} and kind=${d.kind} order by begins desc,id limit 20 offset ${20 * d.page}`,
    );
    return plans;
  },
);
route("GET occurrences", z.strictObject({ id, page }), async (d, u) => {
  const r = await one(
    sql`select kind from routine r join tenure t on t.id=r.period where r.id=${d.id} and ${u.id}=any(t.people)`,
  );
  await enabled(r.kind);
  return query(
    sql`select id,owner,amount,state,due::text,version,item from occurrence where series=${d.id} order by scheduled desc limit 20 offset ${20 * d.page}`,
  );
});
route(
  "POST routines/pause",
  z.strictObject({ id, paused: z.boolean() }),
  async (d, u) => {
    const r = await one(
      sql`update routine r set paused=${d.paused} from tenure t where r.period=t.id and t.ended is null and r.id=${d.id} and r.author=${u.id} and ${u.id}=any(t.people) returning r.kind`,
    );
    await enabled(r.kind);
  },
);
route(
  "POST occurrence",
  z.strictObject({
    id,
    version: z.number().int(),
    action: z.enum(["Пропущено", "Выполнено", "Изменить"]),
    amount: amount.optional(),
    due: z.iso.date().optional(),
    owner: id.optional(),
  }),
  async (d, u) => {
    const r = await one(
      sql`select o.*,r.kind,r.title,r.category,r.people,r.author,t.gid,t.epoch from occurrence o join routine r on r.id=o.series join tenure t on t.id=r.period where o.id=${d.id} and t.ended is null and ${u.id}=any(t.people) and o.state='Запланировано' and o.version=${d.version}::int for update of o`,
    );
    await enabled(r.kind);
    const expense = r.kind === "Расходы",
      actual = d.amount ?? r.amount;
    check(
      r.owner === u.id || (r.author === u.id && d.action !== "Выполнено"),
      "Только исполнитель или автор",
      403,
    );
    if (d.action === "Изменить") {
      check(
        d.due &&
          d.owner &&
          r.people.includes(d.owner) &&
          (!expense || r.owner === d.owner),
      );
      await query(
        sql`update occurrence set due=${d.due}::date,owner=${d.owner},amount=${expense ? actual : 0}::int,reminded=false,version=version+1 where id=${d.id}`,
      );
      await notify([d.owner], "Изменено расписание", "/group");
      return;
    }
    let item = null;
    if (d.action === "Выполнено" && expense) {
      check(actual > 0, "Нужна фактическая сумма");
      item = (
        await one(
          sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,participants,nonce,category) values(${r.gid},${r.epoch}::int,${u.id},'Расходы',${r.title},'По расписанию',${u.id},current_date,'Обычный',${actual}::int,${r.people}::text[],'routine:'||${r.id},${r.category}) returning id`,
        )
      ).id;
      await notify(
        r.people.filter((x: string) => x !== u.id),
        "Записан регулярный расход",
        "/group",
      );
    }
    await query(
      sql`update occurrence set state=${d.action},amount=${item ? actual : r.amount}::int,item=${item},version=version+1 where id=${r.id}`,
    );
  },
);
