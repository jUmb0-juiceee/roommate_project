import { z } from "zod";
import { route, id, page } from "./routes";
import { atomic, query, one, first, sql, notify, check, Row } from "./db";
import { enabled } from "./social";
import {
  departureTasks,
  divide,
  categories,
} from "../../packages/contracts/ledger";
import { periodBalance } from "./workspace";
import { membership, roster } from "./groups";
route("GET periods", z.strictObject({ page }), async (d, u) =>
  query(
    sql`select id,started,ended,epoch,gid,(select json_agg(json_build_object('id',id,'name',name,'unavailable',status<>'active') order by id) from account where id=any(t.people)) members from tenure t where people @> array[${u.id}]::text[] order by started desc,epoch desc limit 20 offset ${20 * d.page}`,
  ),
);
async function scope(period: string, uid: string) {
  return one(
    sql`select * from tenure where id=${period} and ${uid}=any(people)`,
  );
}
function totals(t: Row) {
  return periodBalance(t.gid, t.epoch, t.people);
}
route("GET ledger", z.strictObject({ period: id, page }), async (d, u) => {
  const t = await scope(d.period, u.id);
  return {
    ...(await totals(t)),
    changes: await query(
      sql`select w.title,w.state,w.amount::int,l.created from work_item w join lateral(select created from work_log where item=w.id and body=w.state order by id desc limit 1) l on true where w.gid=${t.gid} and w.epoch=${t.epoch}::int and w.kind='Расходы' and w.state in ('Отменено','Спорный') order by l.created desc limit 10`,
    ),
    payments: await query(
      sql`select id,sender,recipient,amount,state,created,resolved from repayment where period=${d.period} order by created desc,id limit 20 offset ${20 * d.page}`,
    ),
  };
});
route(
  "POST repayment",
  z.strictObject({
    period: id,
    recipient: id,
    amount: z.number().int().positive().max(1e9),
    nonce: id,
  }),
  async (d, u) => {
    await enabled("Расходы");
    const t = await scope(d.period, u.id);
    const old = await first(
      sql`select id,recipient,amount,period from repayment where sender=${u.id} and nonce=${d.nonce}`,
    );
    if (old) {
      check(
        old.period === t.id &&
          old.amount === d.amount &&
          old.recipient === d.recipient,
      );
      return { id: old.id };
    }
    check(
      t.people.includes(d.recipient) &&
        (await first(
          sql`select id from account where status='active' and id=${d.recipient}`,
        )),
      "Получатель недоступен. Долг остаётся в истории",
    );
    const max =
      (await totals(t)).transfers.find(
        (x) => x.from === u.id && x.to === d.recipient,
      )?.amount || 0;
    const pending = await one(
      sql`select coalesce(sum(amount),0)::float n from repayment where period=${t.id} and sender=${u.id} and recipient=${d.recipient} and state='Ожидает'`,
    );
    check(d.amount + pending.n <= max, "Проверьте остаток и ожидающие платежи");
    const row = await one(
      sql`insert into repayment(period,sender,recipient,amount,nonce) values(${t.id},${u.id},${d.recipient},${d.amount}::int,${d.nonce}) returning id`,
    );
    await notify([d.recipient], "Проверьте запись о возмещении", "/group");
    return row;
  },
);
route(
  "POST repayment/respond",
  z.strictObject({ id, action: z.enum(["Получено", "Отклонено", "Отменено"]) }),
  async (d, u) => {
    await enabled("Расходы");
    const r = await one(
      sql`select * from repayment where id=${d.id} and ${u.id} in(sender,recipient) for update`,
    );
    const t = await scope(r.period, u.id);
    check(
      (d.action === "Отменено" ? r.sender : r.recipient) === u.id,
      "Чужая операция",
      403,
    );
    if (r.state === d.action) return;
    check(r.state === "Ожидает");
    if (d.action === "Получено")
      check(
        (await totals(t)).transfers.some(
          (x) =>
            x.from === r.sender && x.to === r.recipient && x.amount >= r.amount,
        ),
        "Баланс изменился, отклоните и создайте новую запись",
      );
    await query(
      sql`update repayment set state=${d.action},resolved=now() where id=${r.id}`,
    );
    await notify(
      [u.id === r.sender ? r.recipient : r.sender],
      "Статус возмещения изменён",
      "/group",
    );
  },
);
const str = z.string().trim().max(100).default("");
route(
  "GET journal",
  z.strictObject({
    period: id,
    page,
    q: str,
    category: str,
    owner: str,
    person: str,
    start: z.iso.date().optional(),
    end: z.iso.date().optional(),
    sort: z.enum(["Дата", "Сумма"]).default("Дата"),
    archive: z.enum(["1"]).optional(),
  }),
  async (d, u) => {
    const t = await scope(d.period, u.id);
    if (d.archive) check(t.ended);
    const cond = sql`w.gid=${t.gid} and w.epoch=${t.epoch}::int and ${d.archive ? sql`w.kind<>'Расходы'` : sql`w.kind='Расходы'`} and (f.enabled or w.kind='Расходы') and (${d.category}='' or category=${d.category}) and (${d.owner}='' or owner=${d.owner}) and (${d.person}='' or ${d.person}=any(participants)) and strpos(lower(title||' '||body),lower(${d.q}))>0 and coalesce(due,created::date) between coalesce(${d.start ?? null}::date,'-infinity') and coalesce(${d.end ?? null}::date,'infinity')`;
    const rows = await query(
      sql`select w.id,w.kind,(select json_agg(json_build_object('id',a.id,'uid',a.uid)) from asset a where a.receipt=w.id and w.state<>'Отменено') images,title,body,owner,author,due::text,created,category,amount::int,method,shares,participants,state,origin,case when nonce like 'purchase:%' then substr(nonce,10) end purchase from work_item w join module f on f.name=w.kind where ${cond} order by ${d.sort === "Сумма" ? sql`amount desc,` : sql``} coalesce(w.due,w.created::date) desc,w.id limit 20 offset ${20 * d.page}`,
    );
    const breakdown = d.archive
      ? []
      : await query(
          sql`select category,sum(amount)::float amount from work_item w join module f on f.name=w.kind where ${cond} and state='Открыто' group by category order by 2 desc`,
        );
    return { rows, breakdown };
  },
);
route(
  "POST carry",
  z.strictObject({ period: id, item: id, epoch: z.number().int() }),
  async (d, u) => {
    const t = await scope(d.period, u.id),
      g = await membership(u.id);
    check(t.ended && t.gid === g.id && g.epoch === d.epoch);
    const w = await one(
      sql`select * from work_item where id=${d.item} and gid=${t.gid} and epoch=${t.epoch}::int and author=${u.id} and kind in ('Задачи','Переезд','Покупки','Обязанности','Правила') and (state in ('Открыто','В работе') or (kind='Правила' and state='Завершено'))`,
    );
    await enabled(w.kind);
    const ids = (await roster(g.id)).map((m) => m.id);
    await query(
      sql`insert into work_item(gid,epoch,author,kind,title,body,priority,amount,participants,nonce,origin) values(${g.id},${g.epoch}::int,${u.id},${w.kind},${w.title},'',${w.priority},0,${ids}::text[],gen_random_uuid()::text,${w.id})`,
    );
    await notify(
      ids.filter((x) => x !== u.id),
      "Новая запись в плане группы",
      "/group",
    );
  },
);

const month = z.string().regex(/^(20|21)[0-9]{2}-(0[1-9]|1[0-2])$/);
route("GET budget", z.strictObject({ period: id, month }), async (d, u) => {
  await enabled("Бюджет");
  const t = await scope(d.period, u.id),
    start = d.month + "-01";
  const limits = await query(
    sql`select scope,category,amount from spending_limit where period=${t.id} and month_start=${start}::date and scope in ('group',${u.id})`,
  );
  const actual = await query(
    sql`select category,sum(amount)::float total,sum(case when ${u.id}=any(participants) then coalesce(shares[array_position(participants,${u.id})],amount/cardinality(participants)+(array_position(participants,${u.id})<=amount%cardinality(participants))::int) else 0 end)::float mine from work_item where gid=${t.gid} and epoch=${t.epoch}::int and kind='Расходы' and state='Открыто' and due>=${start}::date and due<${start}::date+interval '1 month' group by category`,
  );
  const planned = await one(
    sql`select coalesce(sum(o.amount),0)::float total,count(*) filter(where o.amount=0)::int unknown_count from occurrence o join routine r on r.id=o.series where r.period=${t.id} and r.kind='Расходы' and o.state='Запланировано' and o.due>=${start}::date and o.due<${start}::date+interval '1 month'`,
  );
  return { limits, actual, planned };
});
route(
  "POST budget",
  z.strictObject({
    period: id,
    month,
    personal: z.boolean(),
    category: z.union([z.literal("Все"), z.enum(categories)]),
    amount: z.number().int().min(0).max(1e9),
  }),
  async (d, u) => {
    await enabled("Бюджет");
    await enabled("Расходы");
    const t = await scope(d.period, u.id);
    check(
      !t.ended && (d.personal || (await membership(u.id)).leader === u.id),
      "Только личный лимит или лидер текущей группы",
      403,
    );
    const who = d.personal ? u.id : "group",
      start = d.month + "-01";
    if (d.amount)
      await query(
        sql`insert into spending_limit values(${t.id},${who},${start}::date,${d.category},${d.amount}::int) on conflict(period,scope,month_start,category) do update set amount=excluded.amount`,
      );
    else
      await query(
        sql`delete from spending_limit where period=${t.id} and scope=${who} and month_start=${start}::date and category=${d.category}`,
      );
  },
);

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
