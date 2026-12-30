import { z } from "zod";
import { route, id, page } from "./routes";
import { one, query, sql, check } from "./db";
import { membership } from "./groups";
import { cost } from "./cost";
route("GET watches", z.strictObject({ page }), async (d, u) => {
  const g = await membership(u.id);
  return query(sql`select w.id,w.version,w.paused,w.epoch<>${g.epoch}::int stale,
 case when w.epoch=${g.epoch}::int then w.title end title,case when w.epoch=${g.epoch}::int then w.kind end kind,case when w.epoch=${g.epoch}::int then w.maximum end maximum,case when w.epoch=${g.epoch}::int then w.district end district,
 (select json_agg(h) from (select h.lid,h.created,h.rent,h.revision from watch_hit h where h.wid=w.id and w.epoch=${g.epoch}::int order by h.created desc limit 20) h) hits
 from watch w where w.gid=${g.id} order by w.epoch desc,w.id limit 20 offset ${20 * d.page}`);
});
route(
  "POST watches",
  z.strictObject({
    id: id.optional(),
    version: z.number().int().optional(),
    epoch: z.number().int(),
    title: z.string().trim().min(1).max(80),
    kind: z.enum(["", "Квартира", "Комната", "Место"]),
    district: z.string().trim().max(80),
    maximum: z.number().int().min(1).max(10000000),
  }),
  async (d, u) => {
    const g = await membership(u.id);
    check(
      g.leader === u.id && g.epoch === d.epoch,
      "Нужен лидер текущего состава",
      403,
    );
    if (d.district)
      await one(
        sql`select id from city where id=(select city from account where id=${u.id}) and ${d.district}=any(districts)`,
      );
    if (d.id)
      return one(
        sql`update watch set title=${d.title},kind=${d.kind},maximum=${d.maximum}::int,district=${d.district},version=version+1 where id=${d.id} and version=${d.version ?? 0}::int and gid=${g.id} and epoch=${g.epoch}::int returning id`,
      );
    check(
      (
        await one(
          sql`select count(*)::int n from watch where gid=${g.id} and epoch=${g.epoch}::int`,
        )
      ).n < 20,
    );
    return one(
      sql`insert into watch(gid,epoch,title,kind,district,maximum) values(${g.id},${g.epoch}::int,${d.title},${d.kind},${d.district},${d.maximum}::int) returning id`,
    );
  },
);
route(
  "POST watches/action",
  z.strictObject({
    id,
    version: z.number().int(),
    action: z.enum(["Пауза", "Возобновить", "Удалить"]),
  }),
  async (d, u) => {
    const g = await membership(u.id);
    check(g.leader === u.id, "Только лидер", 403);
    const where = sql`id=${d.id} and gid=${g.id} and version=${d.version}::int`;
    return one(
      d.action === "Удалить"
        ? sql`delete from watch where ${where} returning id`
        : sql`update watch set paused=${d.action === "Пауза"},version=version+1 where ${where} and epoch=${g.epoch}::int returning id`,
    );
  },
);
export async function publishGroup(lid: string) {
  const l = await one(
    sql`select *,available::text available_day from listing where id=${lid}`,
  );
  l.available = l.available_day;
  let cursor = "";
  for (;;) {
    const watches =
      await query(sql`select w.*, (select rent from watch_hit where wid=w.id and lid=${lid} order by revision desc limit 1) previous,
 (select json_agg(a.profile||jsonb_build_object('groupLimits',case when t.limits is not null and not exists(select from member x where x.gid=t.id and not(x.uid=any(t.agreed))) then t.limits end) order by m.joined,a.id) from member m join account a on m.uid=a.id where m.gid=w.gid) profiles
 from watch w join team t on t.id=w.gid and t.epoch=w.epoch where w.id>${cursor} and not paused and (w.kind='' or w.kind=${l.kind}) and (district='' or district=${l.district}) and maximum>=${l.rent}::int and not exists(select from member m where m.gid=w.gid and (m.uid=${l.owner} or exists(select from barriers where src=m.uid and dst=${l.owner}))) order by w.id limit 100`);
    const hits = watches.filter((w) => {
      if (
        !w.profiles ||
        w.profiles.length < 2 ||
        w.profiles.length > l.capacity
      )
        return false;
      const c = cost(l, w.profiles.length, w.profiles);
      return (
        !c.conflicts.length &&
        !c.monthlyUnknown &&
        c.monthly <= w.maximum * 100 &&
        c.fit !== "Выше бюджета" &&
        (!w.previous || Math.abs(w.previous - l.rent) * 100 >= w.previous * 5)
      );
    });
    if (hits.length)
      await query(sql`with hits as (
 insert into watch_hit(wid,lid,revision,rent) select unnest(${hits.map((w) => w.id)}::text[]),${lid},${l.revision}::int,${l.rent}::int on conflict do nothing returning wid)
 insert into notice(uid,body,path) select distinct a.id,case when h.wid=any(${hits.filter((w) => w.previous).map((w) => w.id)}::text[]) then 'Групповой поиск · цена изменилась' else 'Групповой поиск · новое жильё' end,${"/housing?group=Да&id=" + lid}::text from hits h join watch w on w.id=h.wid join member m on m.gid=w.gid join account a on a.id=m.uid where a.status='active' and not ('Поиски'=any(a.muted))`);
    if (watches.length < 100) break;
    cursor = watches[watches.length - 1].id;
  }
}
