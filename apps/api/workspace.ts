import { z } from "zod";
import { query, check, sql, one, notify, Row, first } from "./db";
import { route, id, empty, page } from "./routes";
import { membership, roster } from "./groups";
import { enabled } from "./social";
import { text } from "../../packages/contracts";
import { divide, categories, modes } from "../../packages/contracts/ledger";
const kind = z.enum([
  "Задачи",
  "Голосования",
  "Переезд",
  "Инвентарь",
  "Проблемы",
  "Покупки",
  "Обязанности",
  "Расходы",
  "Правила",
]);
const date = z.iso.date();
async function context(uid: string, k: string) {
  await enabled(k);
  const g = await membership(uid);
  const members = (await roster(g.id)).map((p) => p.id as string);
  return { g, members };
}
async function log(
  item: string,
  actor: string,
  body: string,
  members: string[],
) {
  await query(
    sql`insert into work_log(item,actor,body) values(${item},${actor},${body})`,
  );
  await notify(
    members.filter((m) => m !== actor),
    "Группа · обновление в плане",
    "/group",
  );
}
route(
  "POST workspace",
  z.strictObject({
    kind,
    title: text,
    body: z.string().trim().max(1200).default(""),
    priority: z.enum(["Обычный", "Срочно", "Позже"]).default("Обычный"),
    owner: id.optional(),
    due: date.optional(),
    amount: z.number().int().min(0).max(1000000000).default(0),
    options: z.array(text).max(8).default([]),
    secret: z.boolean().default(false),
    participants: z.array(id).max(3).optional(),
    method: z.enum(modes).default("Поровну"),
    category: z.enum(categories).default("Прочее"),
    values: z.array(z.number().int().min(0).max(1e9)).max(3).default([]),
    nonce: id,
    epoch: z.number().int(),
  }),
  async (d, u) => {
    const { g, members } = await context(u.id, d.kind);
    check(g.epoch === d.epoch, "Состав изменился");
    const prev = await first(
      sql`select id from work_item where author=${u.id} and nonce=${d.nonce} and gid=${g.id} and epoch=${g.epoch}`,
    );
    if (prev) return prev;
    const poll = d.kind === "Голосования",
      expense = d.kind === "Расходы";
    const parts = expense ? (d.participants ?? members) : members;
    check(
      parts.length &&
        parts.every((x) => members.includes(x)) &&
        new Set(parts).size === parts.length,
      "Проверьте участников",
    );
    check(!d.owner || members.includes(d.owner), "Нет такого участника");
    check(
      !expense || (d.amount > 0 && d.owner && d.due),
      "Нужны плательщик, дата и сумма",
    );
    check(
      poll
        ? d.options.length >= 2 &&
            new Set(d.options).size === d.options.length &&
            (!d.due || d.due >= new Date().toISOString().slice(0, 10))
        : !d.options.length && !d.secret,
      "Проверьте варианты и срок",
    );
    const r =
      await one(sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,options,participants,secret,nonce)
 values(${g.id},${g.epoch}::int,${u.id},${d.kind},${d.title},${d.body},${d.owner ?? null},${d.due ?? null}::date,${d.priority},${d.amount}::bigint,${d.options}::text[],${parts}::text[],${d.secret},${d.nonce}) returning id`);
    if (expense) {
      const shares = divide(d.amount, parts.length, d.method, d.values);
      check(shares, "Проверьте сумму долей, проценты или веса");
      await query(
        sql`update work_item set category=${d.category},method=${d.method},shares=${shares}::int[] where id=${r.id}`,
      );
    }
    if (["Инвентарь", "Проблемы"].includes(d.kind))
      await query(
        sql`update work_item set category=${d.category} where id=${r.id}`,
      );
    await log(r.id, u.id, "Создано", members);
    return r;
  },
);
route("GET workspace", z.strictObject({ kind, page }), async (d, u) => {
  const { g } = await context(u.id, d.kind);
  const rows =
    await query(sql`select id,author,kind,title,body,owner,due::text,priority,amount::int,category,shares,method,origin,options,participants,secret,version,created,
 case when kind='Голосования' and due<current_date and state='Открыто' then 'Завершено' else state end state
 from work_item where gid=${g.id} and epoch=${g.epoch}::int and kind=${d.kind} order by created desc,id limit 20 offset ${20 * d.page}`);
  if (!rows.length) return [];
  const ids = rows.map((x) => x.id);
  const votes = await query(
    sql`select * from ballot where item=any(${ids}::text[])`,
  );
  const logs = await query(
    sql`select v.* from unnest(${ids}::text[]) x cross join lateral(select actor,item,body,created from work_log where item=x order by id desc limit 15)v`,
  );
  return rows.map((r) => ({
    ...r,
    logs: logs.filter((l) => l.item === r.id),
    votes: votes.filter(
      (v) =>
        v.item === r.id &&
        (!r.secret || r.state === "Завершено" || v.uid === u.id),
    ),
  }));
});
route(
  "POST workspace/action",
  z.strictObject({
    id,
    version: z.number().int(),
    action: z.enum([
      "Куплено",
      "Голос",
      "Комментарий",
      "В работе",
      "Ремонт",
      "Исправно",
      "Архив",
      "Готово",
      "Завершено",
      "Отменено",
      "Спорный",
      "Открыто",
    ]),
    value: z.string().trim().max(500).optional(),
  }),
  async (d, u) => {
    const g = await membership(u.id);
    const r = await one(
      sql`select *,due<current_date expired from work_item where id=${d.id} and gid=${g.id} and epoch=${g.epoch}::int for update`,
    );
    await enabled(r.kind);
    const members = (await roster(g.id)).map((x) => x.id);
    check(r.version === d.version, "Обновите запись");
    if (d.action === "Комментарий") {
      check(d.value);
      await log(d.id, u.id, d.value, members);
      return;
    }
    const poll = r.kind === "Голосования",
      rule = r.kind === "Правила",
      expense = r.kind === "Расходы";
    check(
      !["Отменено", "Завершено"].includes(r.state) && !(poll && r.expired),
      "Уже закрыто",
    );
    check(r.state !== "Куплено", "Покупка уже учтена");
    if (d.action === "Куплено") {
      await enabled("Расходы");
      check(
        r.kind === "Покупки" && Number(r.amount) > 0,
        "Укажите сумму покупки",
      );
      const added = await one(
        sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,participants,nonce) select gid,epoch,${u.id},'Расходы',title,body,${u.id},current_date,priority,amount,participants,'purchase:'||id from work_item where id=${r.id} returning id`,
      );
      await query(
        sql`update work_item set state='Куплено',version=version+1 where id=${r.id}`,
      );
      await log(added.id, u.id, "Из списка покупок", members);
      await log(r.id, u.id, "Записано в расходы", []);
      return;
    }
    if (d.action === "Голос") {
      check(
        (poll && r.options.includes(d.value)) ||
          (rule && ["Согласен", "Пересмотреть"].includes(d.value!)),
      );
      await query(
        sql`insert into ballot values(${r.id},${u.id},${d.value}) on conflict(item,uid) do update set choice=excluded.choice`,
      );
      if (
        rule &&
        (
          await one(
            sql`select count(*)::int n from ballot where item=${r.id} and choice='Согласен'`,
          )
        ).n === members.length
      ) {
        await query(
          sql`update work_item set state='Завершено',version=version+1 where id=${r.id}`,
        );
        await log(r.id, u.id, "Правило принято единогласно", members);
      }
      return;
    }
    if (d.action === "Отменено" || d.action === "Завершено") {
      check(
        r.author === u.id || (!expense && g.leader === u.id),
        "Только автор или лидер",
        403,
      );
      check(d.action !== "Завершено" || poll);
    } else if (expense)
      check(
        (r.state === "Открыто" && d.action === "Спорный") ||
          (r.state === "Спорный" &&
            d.action === "Открыто" &&
            members.length === 1),
        "Спорную запись отменяет автор. Создайте исправленную.",
      );
    else if (r.kind === "Инвентарь")
      check(["Ремонт", "Исправно", "Архив"].includes(d.action));
    else
      check(
        !rule && !poll && ["В работе", "Готово", "Открыто"].includes(d.action),
      );
    await query(
      sql`update work_item set state=${d.action},version=version+1 where id=${r.id}`,
    );
    if (expense && d.action !== "Открыто") {
      const { transfers } = await periodBalance(g.id, g.epoch, members);
      const pending = await query(
        sql`select p.* from repayment p join tenure t on t.id=p.period where t.gid=${g.id} and t.epoch=${g.epoch}::int and p.state='Ожидает' order by p.created,p.id for update of p`,
      );
      for (const p of pending) {
        const left = transfers.find(
          (x) => x.from === p.sender && x.to === p.recipient,
        );
        if (left && left.amount >= p.amount) left.amount -= p.amount;
        else {
          await query(
            sql`update repayment set state='Отменено',resolved=now() where id=${p.id}`,
          );
          await notify(
            [p.sender, p.recipient],
            "Ожидающее возмещение отменено после пересчёта долга",
            "/group",
          );
        }
      }
    }
    await log(r.id, u.id, d.action, members);
  },
);
export function balance(members: string[], rows: Row[]) {
  const summary = members.map((uid) => ({
    uid,
    paid: 0,
    share: 0,
    net: 0,
    settled: 0,
  }));
  for (const row of rows) {
    const payer = summary.find((x) => x.uid === row.owner)!;
    const amount = Number(row.amount),
      n = row.participants.length;
    if (row.payment) {
      payer.settled += amount;
      summary.find((x) => x.uid === row.participants[0])!.settled -= amount;
      continue;
    }
    payer.paid += amount;
    for (const [i, uid] of row.participants.entries())
      summary.find((x) => x.uid === uid)!.share +=
        row.shares?.[i] ?? Math.floor(amount / n) + Number(i < amount % n);
  }
  for (const s of summary) s.net = s.paid - s.share + s.settled;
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
export async function periodBalance(
  gid: string,
  epoch: number,
  members: string[],
) {
  // Aggregate per payer and beneficiary, rounding each individual receipt first.
  const rows =
    await query(sql`select w.owner,array[p.uid] participants,sum(coalesce(w.shares[p.i::int],w.amount/cardinality(w.participants)+(p.i<=w.amount%cardinality(w.participants))::int))::bigint amount,false payment
 from work_item w cross join lateral unnest(w.participants) with ordinality p(uid,i)
 where w.gid=${gid} and w.epoch=${epoch}::int and w.kind='Расходы' and w.state='Открыто' group by w.owner,p.uid
 union all select sender,array[recipient],sum(amount)::bigint,true from repayment r join tenure t on t.id=r.period where t.gid=${gid} and t.epoch=${epoch}::int and state='Получено' group by sender,recipient`);
  return balance(members, rows);
}
route("GET balance", empty, async (_, u) => {
  const { g, members } = await context(u.id, "Расходы");
  return periodBalance(g.id, g.epoch, members);
});
route("GET agenda", empty, async (_, u) =>
  query(sql`select * from (
 select w.id,w.kind,w.title,w.due::timestamp at time zone 'UTC' slot,'/group' path from work_item w join member m on m.gid=w.gid and m.uid=${u.id} join team t on t.id=m.gid and t.epoch=w.epoch join module f on f.name=w.kind and f.enabled where w.state in ('Открыто','В работе') and w.kind not in ('Расходы','Инвентарь') and w.due>=current_date
 union all select s.id,'Жильё',coalesce(s.title,l.title),s.deadline::timestamp at time zone 'UTC',case when s.gid is null then '/housing' else '/group' end from saved s left join listing l on l.id=s.lid where s.deadline>=current_date and ((s.gid is null and s.uid=${u.id}) or exists(select from member where gid=s.gid and uid=${u.id}))
 union all select o.id,r.kind,r.title,o.due::timestamp at time zone 'UTC','/group' from occurrence o join routine r on r.id=o.series join tenure t on t.id=r.period join module f on f.name=r.kind where f.enabled and t.ended is null and ${u.id}=any(t.people) and o.state='Запланировано' and o.due>=current_date
 union all select m.cid,'Знакомство',m.kind,m.slot,'/messages?id='||m.cid from meeting m join chat c on c.id=m.cid where ${u.id} in(c.a,c.b) and not c.closed and m.state='Подтверждено' and m.slot>=now() and exists(select from module where name='Знакомство' and enabled) and not exists(select from barriers where src=c.a and dst=c.b)
 union all select r.id,'Просмотр',l.title,r.slot,'/applications?id='||r.id from request r join listing l on l.id=r.lid where r.state='Просмотр подтверждён' and not r.done and r.slot>=now() and (l.owner=${u.id} or (${u.id}=any(r.participants) and (r.gid is null or exists(select from member where gid=r.gid and uid=${u.id}))))
 ) v order by slot,id limit 100`),
);

route("GET plan/summary", empty, async (_, u) => {
  const g = await membership(u.id);
  return query(
    sql`select w.kind,count(*)::int total,count(*) filter(where w.state in ('Готово','Куплено','Завершено'))::int finished,coalesce(sum(amount) filter(where w.state in ('Открыто','В работе')),0)::float planned from work_item w join module f on f.name=w.kind and f.enabled where w.gid=${g.id} and w.epoch=${g.epoch}::int and w.state<>'Отменено' and w.kind<>'Расходы' group by w.kind order by w.kind`,
  );
});
