import { z } from "zod";
import { route, byId, id, page, empty } from "./routes";
import { atomic, query, check, first, one, sql, notify, Row } from "./db";
import { match } from "./matching";
import { visibleExtras, money, text } from "../../packages/contracts";
import { recruiting, fitsThird, stopForBlock } from "./groups";
export async function active(uid: string) {
  return (
    await one(
      sql`select profile from account where id=${uid} and state='Активна' and status='active'`,
    )
  ).profile;
}
export async function allowed(a: string, b: string) {
  check(
    a !== b &&
      !(await first(sql`select 1 from barriers where src=${a} and dst=${b}`)),
    "Контакт недоступен",
    403,
  );
}
const filters = z.strictObject({
  page,
  scope: z.enum(["all", "in", "out", "skip", "saved", "groups"]).default("all"),
  district: text.optional(),
  city: text.optional(),
  goal: text.optional(),
  pet: text.optional(),
  smoke: text.optional(),
  min: money.optional(),
  max: money.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sort: text.optional(),
  months: z.coerce.number().int().min(1).max(120).optional(),
  hobby: text.optional(),
  social: text.optional(),
  id: id.optional(),
});
function extrasFit(f: Row, p: Row) {
  if (f.months && (f.months < p.min || f.months > p.max)) return false;
  if (!f.hobby && !f.social) return true;
  const extra = visibleExtras(p);
  return (
    (!f.social || extra.social === f.social) &&
    (!f.hobby || extra.interests?.toLowerCase().includes(f.hobby.toLowerCase()))
  );
}
route("GET people", filters, async (f, u) => {
  const a = await active(u.id),
    limit = 20 * (f.page + 1);
  const team = await recruiting(u.id);
  const groups = f.scope === "groups";
  if (groups) check(!team, "Группа уже сформирована");
  let rows: Row[] = [],
    after = "";
  for (;;) {
    const batch = await query(sql`select a.id,a.profile,a.seen,i.kind,b.note,
 ${(f.scope === "in" || groups) && !team ? sql`exists(select from member where uid=a.id)` : sql`false`} as grouped from account a
 left join candidate b on b.target=a.id and b.uid=${u.id} left join interest i on i.src=${u.id} and i.dst=a.id and (i.until is null or i.until>now())
 where a.state='Активна' and a.status='active' and a.id<>${u.id} and a.city=${a.city} and a.id>${after}
 and a.startdate<=${a.enddate}::date and a.enddate>=${a.startdate}::date
 and a.budget between ${f.min || 0} and ${f.max ?? 10000000}
 and not exists(select from barriers where src=${u.id} and dst=a.id)
 and not exists(select from chat where not closed and chat.a=least(${u.id},a.id) and chat.b=greatest(${u.id},a.id))
 and (not exists(select from member where uid=a.id) ${!team && (f.scope === "in" || groups) ? sql`or exists(select from team t where t.leader=a.id and cardinality(t.recruiting)=2)` : sql``})
 ${team ? sql`and not exists(select from barriers where src=any(${team.map((p) => p.id)}::text[]) and dst=a.id)` : sql``}
 ${f.id ? sql`and a.id=${f.id}` : sql``}
 ${groups ? sql`and i.kind is null and exists(select from team t where t.leader=a.id and cardinality(t.recruiting)=2)` : f.scope === "saved" ? sql`and b.uid is not null` : f.scope === "in" ? sql`and exists(select from interest where src=a.id and dst=${u.id} and kind='like') and i.kind is null` : f.scope === "all" ? sql`and i.kind is null` : sql`and i.kind=${f.scope === "out" ? "like" : "skip"}`}
 ${f.city ? sql`and a.city=${f.city}` : sql``}${f.district ? sql`and (${f.district}=any(a.districts) or cardinality(a.districts)=0)` : sql``}
 ${f.from ? sql`and a.enddate>=${f.from}::date` : sql``}${f.to ? sql`and a.startdate<=${f.to}::date` : sql``}
 ${f.goal ? sql`and profile->>'goal'=${f.goal}` : sql``}${f.pet ? sql`and profile->>'pet'=${f.pet}` : sql``}${f.smoke ? sql`and profile->>'smoke'=${f.smoke}` : sql``}
 order by a.id limit 1500`);
    for (const item of batch) {
      const p = item.profile,
        m = match(a, p);
      if (!m || !extrasFit(f, p) || (team && !fitsThird(team, p))) continue;
      if (item.grouped) {
        const group = await recruiting(item.id);
        if (
          !group ||
          !fitsThird(group, a) ||
          (await first(
            sql`select from barriers where src=${u.id} and dst=any(${group.map((x) => x.id)}::text[])`,
          ))
        )
          continue;
        item.third = true;
        item.scores = group.map((x) => match(x.profile, a)?.score);
        m.score = Math.min(...item.scores);
      }
      if (team)
        m.score = Math.min(...team.map((x) => match(x.profile, p)?.score ?? 0));
      const {
        name,
        avatar,
        age,
        bio,
        city,
        districts,
        goal,
        startdate,
        enddate,
        budget,
        size,
        sleep,
        clean,
        noise,
        guests,
        smoke,
        pet,
      } = p;
      rows.push({
        id: item.id,
        saved: item.note !== null,
        note: item.note,
        extras: visibleExtras(p),
        gallery: p.gallery,
        common: districts.filter((d: string) => a.districts.includes(d)),
        window: [
          a.startdate > startdate ? a.startdate : startdate,
          a.enddate < enddate ? a.enddate : enddate,
        ],
        difference: budget - a.budget,
        third: item.third || !!team,
        groupScores: item.scores,
        seen: item.seen,
        name,
        avatar,
        age,
        bio,
        city,
        districts,
        goal,
        startdate,
        enddate,
        budget,
        size,
        sleep,
        clean,
        noise,
        guests,
        smoke,
        pet,
        ...m,
      });
    }
    rows.sort(
      (a, b) =>
        (f.sort === "Бюджет"
          ? a.budget - b.budget
          : f.sort === "Свежие"
            ? 0
            : b.score - a.score) ||
        b.seen - a.seen ||
        a.id.localeCompare(b.id),
    );
    rows = rows.slice(0, limit);
    if (batch.length < 1500) break;
    after = batch.at(-1)!.id;
  }
  return rows.slice(f.page * 20).map(({ seen: _seen, ...r }) => r);
});
export async function readers(cid: string, ids: string[]) {
  for (const uid of ids)
    await query(
      sql`insert into reader(cid,uid,floor_id) values(${cid},${uid},coalesce((select max(id) from message where cid=${cid}),0)) on conflict do nothing`,
    );
}
route(
  "POST interests",
  z.strictObject({ id, action: z.enum(["like", "skip", "undo"]) }),
  async ({ id: b, action }, u) => {
    const a = u.id;
    await allowed(a, b);
    if (action === "undo") {
      await query(sql`delete from interest where src=${a} and dst=${b}`);
      return;
    }
    const [x, y] = [a, b].sort();
    await query(
      sql`select id from account where id in (${x},${y}) order by id for update`,
    );
    const existing = await first(
      sql`select id from chat where a=${x} and b=${y} and not closed`,
    );
    if (existing) return existing;
    const pa = await active(a),
      pb = await active(b),
      team = await recruiting(a);
    check(match(pa, pb));
    if (team) {
      check(fitsThird(team, pb));
      for (const m of team) await allowed(m.id, b);
    }
    if (await first(sql`select from member where uid=${b}`)) {
      const incoming = await recruiting(b);
      check(!team && incoming && fitsThird(incoming, pa));
      for (const m of incoming) await allowed(m.id, a);
    }
    const prev = await first(
      sql`select kind from interest where src=${a} and dst=${b}`,
    );
    if (prev?.kind === action && action === "like") return;
    await query(
      sql`insert into interest values(${a},${b},${action},${action === "skip" ? sql`now()+interval '14 days'` : sql`null`}) on conflict(src,dst) do update set kind=excluded.kind,until=excluded.until`,
    );
    if (action === "skip") return;
    if (
      !(await first(
        sql`select from interest where src=${b} and dst=${a} and kind='like'`,
      ))
    ) {
      await notify([b], "Новый интерес", "/people?scope=in");
      return;
    }
    const c = await one(
      sql`insert into chat(kind,a,b) values('Личный',${x},${y}) returning id`,
    );
    await readers(c.id, [a, b]);
    await query(
      sql`delete from interest where src in (${a},${b}) and dst in (${a},${b})`,
    );
    await notify([a, b], "Взаимный интерес", "/messages?id=" + c.id);
    return { ...c, message: "Совпадение! Чат открыт в сообщениях" };
  },
);
export async function closePair(a: string, b: string) {
  await query(
    sql`delete from invite i using team t where t.id=i.gid and ((i.uid=${a} and t.leader=${b}) or (i.uid=${b} and t.leader=${a}))`,
  );
  await query(
    sql`update chat set closed=true where a=least(${a},${b}) and b=greatest(${a},${b})`,
  );
  await query(
    sql`delete from interest where src in (${a},${b}) and dst in (${a},${b})`,
  );
}
route("GET blocks", z.strictObject({ page }), async (f, u) =>
  query(
    sql`select id,name from blocked join account on dst=id where src=${u.id} order by id limit 20 offset ${f.page * 20}`,
  ),
);
route("POST unblock", byId, async ({ id }, u) => {
  await query(sql`delete from blocked where src=${u.id} and dst=${id}`);
});
route("POST block", byId, async ({ id }, u) => {
  check(id !== u.id);
  await one(sql`select id from account where id=${id}`);
  await closePair(id, u.id);
  await stopForBlock(u.id, id);
  await query(
    sql`insert into blocked values(${u.id},${id}) on conflict do nothing`,
  );
});
const permitted = (uid: string) =>
  sql`not exists(select from reader other join barriers b on b.dst=other.uid and b.src=${uid} where other.cid=c.id)`;
const chats = (uid: string) =>
  sql`select c.id,c.sync_rev,kind,closed,a,b,r.pos,r.floor_id,r.archived,r.muted,r.pinned,(select name from account where id=case when a=${uid} then b else a end) name from chat c join reader r on c.id=r.cid where r.uid=${uid} and ${permitted(uid)}`;
export async function chat(uid: string, cid: string) {
  return one(sql`${chats(uid)} and c.id=${cid}`);
}
route("POST matches/end", byId, async ({ id }, u) => {
  const c = await chat(u.id, id);
  check(c.a && !c.closed);
  await closePair(c.a, c.b);
});
route(
  "GET conversations",
  z.strictObject({
    page,
    archive: z.literal("1").optional(),
    q: z.string().trim().max(80).optional(),
  }),
  async (f, u) =>
    query(
      sql`select t.*,m.body,(select count(*)::int from message where cid=t.id and id>t.floor_id and not removed and id>pos and uid<>${u.id}) unread from (${chats(u.id)}) t left join lateral(select body,created from message where cid=t.id and id>t.floor_id order by id desc limit 1)m on true where t.archived=${!!f.archive} ${f.q ? sql`and exists(select from message where cid=t.id and id>t.floor_id and not removed and body ilike ${"%" + f.q + "%"})` : sql``} order by t.pinned desc,m.created desc nulls last,t.id limit 20 offset ${f.page * 20}`,
    ),
);
const cursor = z.coerce.number().int().nonnegative();
route(
  "GET messages",
  z.strictObject({
    id,
    after: cursor.optional(),
    before: cursor.optional(),
    since: cursor.optional(),
    lowest: cursor.optional(),
  }),
  async (f, u) =>
    atomic(async () => {
      const c = await chat(u.id, f.id);
      const delta = f.since !== undefined;
      c.readers = (
        await query(
          sql`select pos from reader where cid=${f.id} and uid<>${u.id}`,
        )
      ).map((x) => x.pos);
      c.mark = await first(
        sql`select m.id,m.body from reader r join message m on m.id=r.bookmark and m.cid=r.cid and m.id>r.floor_id where r.cid=${f.id} and r.uid=${u.id} and not removed`,
      );
      const rows = await query(
        sql`select m.sync_rev,m.id,m.body,m.attachment,m.uid,a.name,m.created,m.edited,m.removed,case when not m.removed then (select jsonb_agg(jsonb_build_object('icon',icon,'mine',uid=${u.id})) from reaction where mid=m.id) end reactions,(select left(parent.body,160) from message parent where parent.id=m.reply and parent.cid=m.cid and parent.id>${c.floor_id}) quote from message m join account a on m.uid=a.id where m.cid=${f.id} and m.id>${c.floor_id}::int and ${delta ? sql`m.sync_rev>${f.since}::int and m.id>=${f.lowest ?? 0}::int order by m.sync_rev` : sql`m.id>${f.after ?? 0}::int and m.id<${f.before ?? 2147483647}::int order by m.id ${f.after ? sql`asc` : sql`desc`}`} limit 40`,
      );
      return {
        chat: c,
        rows: delta || f.after ? rows : rows.reverse(),
        revision: delta && rows.length === 40 ? rows[39].sync_rev : c.sync_rev,
      };
    }),
);
route(
  "POST messages/send",
  z.strictObject({
    id,
    body: z.string().trim().min(1).max(3000),
    attachment: id.optional(),
    nonce: id.optional(),
    reply: z.number().int().positive().optional(),
  }),
  async ({ id, body, attachment, nonce, reply }, u) => {
    const c = await chat(u.id, id);
    check(!c.closed);
    await query(
      sql`update reader set draft='' where cid=${id} and uid=${u.id} and draft=${body}`,
    );
    if (reply)
      await one(
        sql`select id from message where cid=${id} and id=${reply} and id>${c.floor_id} and not removed`,
      );
    if (
      nonce &&
      (await first(
        sql`select from message where cid=${id} and uid=${u.id} and nonce=${nonce}`,
      ))
    )
      return;
    if (attachment)
      await one(
        sql`select id from asset where id=${attachment} and uid=${u.id} and purpose='chat'`,
      );
    await query(
      sql`insert into message(cid,uid,body,attachment,nonce,reply) values(${id},${u.id},${body},${attachment || null},${nonce ?? null},${reply ?? null}::int) on conflict(cid,uid,nonce) do nothing`,
    );
    const path = "/messages?id=" + id;
    await query(
      sql`insert into notice(uid,body,path) select uid,'Новое сообщение',${path} from reader r where not r.muted and not r.archived and not exists(select from account where account.id=r.uid and 'Сообщения'=any(muted)) and cid=${id} and uid<>${u.id} and not exists(select from notice n where n.uid=r.uid and not seen and n.path=${path} and body='Новое сообщение')`,
    );
  },
);
route(
  "POST messages/read",
  z.strictObject({ id, pos: cursor }),
  async ({ id, pos }, u) => {
    await chat(u.id, id);
    await query(
      sql`update reader set pos=greatest(pos,${pos}::int) where cid=${id} and uid=${u.id} and exists(select from message where cid=${id} and id>reader.floor_id and id=${pos})`,
    );
  },
);
route(
  "GET notifications",
  z.strictObject({
    page,
    category: z
      .enum([
        "messages",
        "group",
        "applications",
        "people",
        "housing",
        "unread",
      ])
      .optional(),
  }),
  async (f, u) =>
    query(
      sql`select id,body,path,seen,created from notice where uid=${u.id} ${f.category === "unread" ? sql`and not seen` : f.category ? sql`and path like ${"/" + f.category + "%"}` : sql``} order by id desc limit 20 offset ${20 * f.page}`,
    ),
);
route(
  "POST notifications/read",
  z.strictObject({ id: cursor.optional() }),
  async (f, u) => {
    await query(
      sql`update notice set seen=true where uid=${u.id} ${f.id !== undefined ? sql`and id=${f.id}` : sql``}`,
    );
  },
);
route("GET overview", empty, async (_, u) => {
  const counters =
    await one(sql`select (select count(*)::int from chat where not closed and (a=${u.id} or b=${u.id})) matches,
 (select count(*)::int from member where gid in(select gid from member where uid=${u.id})) members`);
  const visit = await first(
    sql`select r.id,r.slot,l.title from request r join listing l on l.id=r.lid where r.state='Просмотр подтверждён' and r.slot>now() and (l.owner=${u.id} or ${u.id}=any(participants)) order by r.slot limit 1`,
  );
  const offers = await query(
    sql`select id,title,rent,kind from listing where state='Опубликовано' and expires>now() order by updated desc,id limit 3`,
  );
  return { ...counters, visit, offers };
});

route(
  "POST messages/change",
  z.strictObject({
    id,
    mid: z.number().int().positive(),
    body: z.string().trim().min(1).max(3000).nullable(),
  }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    check(!c.closed || d.body === null);
    return one(
      sql`update message set body=${d.body ?? "Сообщение удалено"},edited=now(),removed=${d.body === null},attachment=case when ${d.body === null} then null else attachment end where cid=${d.id} and id>${c.floor_id} and id=${d.mid} and uid=${u.id} and not removed returning id`,
    );
  },
);
route(
  "POST conversations/options",
  z.strictObject({
    id,
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    muted: z.boolean().optional(),
  }),
  async (d, u) => {
    await chat(u.id, d.id);
    return one(
      sql`update reader set pinned=coalesce(${d.pinned ?? null}::boolean,pinned),archived=coalesce(${d.archived ?? null}::boolean,archived),muted=coalesce(${d.muted ?? null}::boolean,muted) where uid=${u.id} and cid=${d.id} returning cid`,
    );
  },
);
route(
  "GET messages/find",
  z.strictObject({ id, page, q: z.string().trim().min(1).max(80) }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    return query(
      sql`select id,body,created from message where cid=${d.id} and id>${c.floor_id} and not removed and body ilike ${"%" + d.q + "%"} order by id desc limit 20 offset ${20 * d.page}`,
    );
  },
);
route(
  "POST people/searches",
  z.strictObject({
    name: text,
    filters: filters.omit({ id: true, scope: true, page: true }),
  }),
  async (d, u) => {
    await active(u.id);
    return one(
      sql`insert into search(uid,name,filters,people) values(${u.id},${d.name},${JSON.stringify(d.filters)}::jsonb,true) returning id`,
    );
  },
);
route("GET people/searches", z.strictObject({ page }), async (d, u) =>
  query(
    sql`select id,name,filters,enabled from search where uid=${u.id} and people order by created desc,id limit 20 offset ${d.page * 20}`,
  ),
);
export async function alertCandidates(candidate: string, p: Row) {
  let last = "";
  while (true) {
    const rows =
      await query(sql`select s.id,s.uid,a.profile,s.filters from search s join account a on s.uid=a.id
 where s.people and s.enabled and s.id>${last} and a.id<>${candidate} and a.city=${p.city} and a.state='Активна' and a.status='active' and not ('Поиски'=any(a.muted))
 and not exists(select from member where uid in (s.uid,${candidate}))
 and not exists(select from barriers where src=s.uid and dst=${candidate})
 and not exists(select from interest where src=s.uid and dst=${candidate} and (until is null or until>now()))
 and not exists(select from chat where not closed and chat.a=least(s.uid,${candidate}) and chat.b=greatest(s.uid,${candidate}))
 and not exists(select from candidate_hit where sid=s.id and candidate=${candidate}) order by s.id limit 100`);
    for (const r of rows) {
      const f = r.filters;
      if (
        ["city", "goal", "pet", "smoke"].some((k) => f[k] && f[k] !== p[k]) ||
        f.min > p.budget ||
        f.max < p.budget ||
        f.from > p.enddate ||
        f.to < p.startdate ||
        (f.district &&
          p.districts.length &&
          !p.districts.includes(f.district)) ||
        !extrasFit(f, p) ||
        !match(p, r.profile)
      )
        continue;
      if (
        await first(
          sql`insert into candidate_hit values(${r.id},${candidate}) on conflict do nothing returning sid`,
        )
      )
        await notify(
          [r.uid],
          "Новое совпадение с сохранённым поиском",
          "/people?" + new URLSearchParams(f),
        );
    }
    if (rows.length < 100) break;
    last = rows.at(-1)!.id;
  }
}

route(
  "POST people/save",
  z.strictObject({
    id,
    note: z.string().trim().max(800).optional(),
    remove: z.boolean().optional(),
  }),
  async (d, u) => {
    if (d.remove) {
      await query(
        sql`delete from candidate where uid=${u.id} and target=${d.id}`,
      );
      return;
    }
    await allowed(u.id, d.id);
    const a = await active(u.id),
      b = await active(d.id);
    check(match(a, b));
    await query(
      sql`insert into candidate(uid,target,note) values(${u.id},${d.id},${d.note ?? ""}) on conflict(uid,target) do update set note=excluded.note`,
    );
  },
);

route("POST notifications/clear", empty, async (_, u) => {
  await query(sql`delete from notice where uid=${u.id} and seen`);
});
route(
  "POST messages/mark",
  z.strictObject({
    id,
    mid: cursor,
    icon: z.enum(["👍", "❤️", "✅", ""]).optional(),
    clear: z.boolean().optional(),
  }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    check(!c.closed);
    await one(
      sql`select id from message where cid=${d.id} and id=${d.mid} and id>${c.floor_id} and not removed`,
    );
    if (d.icon === undefined)
      await query(
        sql`update reader set bookmark=${d.clear ? null : d.mid}::int where cid=${d.id} and uid=${u.id}`,
      );
    else if (d.icon)
      await query(
        sql`insert into reaction values(${d.mid}::int,${u.id},${d.icon}) on conflict(mid,uid) do update set icon=excluded.icon`,
      );
    else
      await query(sql`delete from reaction where mid=${d.mid} and uid=${u.id}`);
  },
);
route("GET draft", byId, async (d, u) => {
  const c = await chat(u.id, d.id);
  check(!c.closed);
  return one(sql`select draft from reader where cid=${d.id} and uid=${u.id}`);
});
route(
  "POST draft",
  z.strictObject({ id, body: z.string().max(3000) }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    check(!c.closed);
    await query(
      sql`update reader set draft=${d.body} where cid=${d.id} and uid=${u.id}`,
    );
  },
);
