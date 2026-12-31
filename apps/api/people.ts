import { track } from "./analytics";
import "./conversations";
import "./notices";
import { active, allowed, readers, closePair } from "./contact";
import { filters, extrasFit, searchPeople } from "./discovery";
import { z } from "zod";
import { route, byId, id, page } from "./routes";
import { query, check, first, one, sql, notify, Row } from "./db";
import { match } from "./matching";
import { text } from "../../packages/contracts";
import { recruiting, fitsThird, stopForBlock } from "./groups";
route("GET people", filters, (f, u) => searchPeople(f, u.id));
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
    track(a, "interest_sent");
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
    track(a, "mutual_match_created");
    track(b, "mutual_match_created");
    await query(
      sql`delete from interest where src in (${a},${b}) and dst in (${a},${b})`,
    );
    await notify([a, b], "Взаимный интерес", "/messages?id=" + c.id);
    return { ...c, message: "Совпадение! Чат открыт в сообщениях" };
  },
);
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
