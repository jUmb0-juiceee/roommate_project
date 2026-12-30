import { z } from "zod";
import { route, id, page } from "./routes";
import { one, query, sql, check, first } from "./db";
import { membership, roster } from "./groups";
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
  const watches = await query(
    sql`select w.* from watch w join team t on t.id=w.gid and t.epoch=w.epoch where not paused and (w.kind='' or w.kind=${l.kind}) and (district='' or district=${l.district}) and maximum>=${l.rent}::int and not exists(select from member m where m.gid=w.gid and (m.uid=${l.owner} or exists(select from barriers where src=m.uid and dst=${l.owner})))`,
  );
  for (const w of watches) {
    const people = await roster(w.gid);
    if (people.length < 2 || people.length > l.capacity) continue;
    const c = cost(
      l,
      people.length,
      people.map((x) => x.profile),
    );
    if (
      c.conflicts.length ||
      c.monthlyUnknown ||
      c.monthly > w.maximum * 100 ||
      c.fit === "Выше бюджета"
    )
      continue;
    const prev = await first(
      sql`select rent from watch_hit where wid=${w.id} and lid=${lid} order by revision desc limit 1`,
    );
    if (prev && Math.abs(prev.rent - l.rent) * 100 < prev.rent * 5) continue;
    const hit = await first(
      sql`insert into watch_hit(wid,lid,revision,rent) values(${w.id},${lid},${l.revision}::int,${l.rent}::int) on conflict do nothing returning lid`,
    );
    if (hit)
      await query(
        sql`insert into notice(uid,body,path) select a.id,${prev ? "Групповой поиск · цена изменилась" : "Групповой поиск · новое жильё"},${"/housing?group=Да&id=" + lid} from account a join member m on m.uid=a.id where m.gid=${w.gid} and a.status='active' and not ('Поиски'=any(a.muted))`,
      );
  }
}
