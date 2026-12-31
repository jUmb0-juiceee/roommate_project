import { z } from "zod";
import { route, byId, id, page } from "./routes";
import { one, query, check, first, sql, notify } from "./db";
import { stopRequests, roster, membership } from "./groups";
import { text } from "../../packages/contracts";
import { columns, plans, card } from "./catalog-read";
import { schema, externalCard } from "./external";
route("POST bookmarks", schema, async (d, u) => {
  const { id: sid, version, url, title, price, note, ...raw } = d;
  const ext = JSON.stringify(
    Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== "")),
  );
  const old = sid ? await saved(sid, u.id) : null;
  if (old)
    check(
      old.url && (old.uid === u.id || old.leader === u.id),
      "Только автор или лидер",
      403,
    );
  const gid = old?.gid ?? null;
  check(
    !(await first(
      sql`select id from saved where id<>${sid ?? ""} and url=${url} and ${gid ? sql`gid=${gid}` : sql`gid is null and uid=${u.id}`}`,
    )),
    "Ссылка уже добавлена",
  );
  if (!old)
    return one(
      sql`insert into saved(uid,url,title,price,note,ext) values(${u.id},${url},${title},${price}::int,${note},${ext}::jsonb) returning id`,
    );
  const updated = await one(
    sql`update saved set title=${title},price=${price}::int,note=${gid ? old.note : note},url=${url},ext=${ext}::jsonb,ext_version=ext_version+1 where id=${sid} and ext_version=${version ?? 1}::int returning id`,
  );
  await stageLog(
    old.id,
    u.id,
    "Изменено вручную · " +
      old.price +
      " → " +
      price +
      " ₽ · " +
      (d.availability || "актуальность уточнить"),
  );
  if (gid) await query(sql`delete from vote where sid=${sid}`);
  return updated;
});
route(
  "POST saved/add",
  z.strictObject({
    id,
    group: z.boolean().default(false),
    external: z.boolean().default(false),
  }),
  async (d, u) => {
    const gid = d.group ? (await membership(u.id)).id : null;
    if (d.external) {
      check(gid);
      return one(
        sql`insert into saved(uid,gid,url,title,price,note,ext) select uid,${gid},url,title,price,'',ext from saved s where id=${d.id} and uid=${u.id} and gid is null and url is not null and not exists(select from saved g where g.gid=${gid} and g.url=s.url) returning id`,
      );
    }
    return one(
      sql`insert into saved(uid,gid,lid,revision) select ${u.id},${gid},id,revision from listing where id=${d.id} and state='Опубликовано' and expires>now() returning id`,
    );
  },
);
export async function saved(id: string, uid: string) {
  return one(
    sql`select s.*,t.leader from saved s left join team t on s.gid=t.id where s.id=${id} and ((gid is null and uid=${uid}) or exists(select from member m where m.gid=s.gid and m.uid=${uid}))`,
  );
}
export async function changedAllocation(
  sid: string,
  previouslyAgreed: boolean,
) {
  await stopRequests(
    sql`r.state in ('Согласование','Отправлена','Обсуждение','Предложено время') and (r.details->'split'->>'agreed')::boolean=${previouslyAgreed} and exists(select from saved s where s.id=${sid} and s.gid=r.gid and s.lid=r.lid)`,
    "Распределение расходов изменилось. Нужна новая заявка",
  );
}
route("POST saved/remove", byId, async ({ id }, u) => {
  const s = await saved(id, u.id);
  check(s.uid === u.id || s.leader === u.id);
  if (s.gid && s.lid) await changedAllocation(id, true);
  await query(sql`delete from saved where id=${id}`);
});
route(
  "GET saved",
  z.strictObject({
    page,
    group: z.literal("1").optional(),
    folder: text.optional(),
    q: z.string().max(80).optional(),
    source: z.enum(["", "ROOMMATE", "Внешние"]).optional(),
    stage: text.optional(),
  }),
  async (f, u) => {
    const gid = f.group ? (await membership(u.id)).id : null;
    const pricing = gid ? await plans(gid) : null;
    const ps = gid
      ? (await roster(gid)).map((p) => ({ ...p.profile, id: p.id }))
      : [];
    const rows = await query(
      sql`select s.id,s.uid,s.url,s.title,s.price,s.note,(select json_agg(json_build_object('id',a.id,'uid',a.uid)) from asset a where a.external_id=s.id) images,s.ext,s.ext_version,coalesce(sys.state,s.tracking) tracking,sys.state system_stage,s.track_version,s.responsible,s.deadline::text,s.lid,s.revision,a.name,sl.folder,sl.tags,sl.note private_note from saved s join account a on a.id=s.uid left join saved_label sl on sl.sid=s.id and sl.uid=${u.id} left join lateral(select r.state from request r where r.lid=s.lid and r.gid is not distinct from s.gid and ${u.id}=any(r.participants) and (not r.done or r.state='Заселились') order by r.done,r.version desc limit 1) sys on true where (${f.source || ""}='' or (s.url is not null)=${f.source === "Внешние"}) and (${f.q || ""}='' or strpos(lower(coalesce(s.title,(select title from listing where id=s.lid),'')||' '||coalesce(sl.tags,'')||' '||coalesce(s.ext->>'source','')),lower(${f.q || ""}))>0) and ${f.stage ? sql`coalesce(sys.state,s.tracking)=${f.stage} and` : sql``} ${f.folder ? sql`lower(sl.folder)=lower(${f.folder}) and` : sql``} ${gid ? sql`s.gid=${gid}` : sql`s.uid=${u.id} and s.gid is null`} order by s.id limit 20 offset ${f.page * 20}`,
    );
    if (!rows.length) return rows;
    const lids = rows.map((r) => r.lid).filter(Boolean);
    const listings = lids.length
      ? await query(
          sql`select ${columns},owner=${u.id} mine from listing l where l.id=any(${lids}::text[])`,
        )
      : [];
    const cards = new Map(listings.map((l) => [l.id, l]));
    const votes = gid
      ? await query(
          sql`select v.sid,v.uid,a.name,v.choice,v.note,v.revision from vote v join account a on a.id=v.uid join member m on m.uid=v.uid and m.gid=${gid} where v.sid=any(${rows.map((r) => r.id)}::text[])`,
        )
      : [];
    for (const r of rows) {
      if (r.lid) {
        const l = cards.get(r.lid);
        check(l, "Объявление недоступно", 404);
        r.listing = l.live
          ? card(l, ps, pricing?.get(l.id))
          : { id: l.id, title: l.title, live: false };
      }
      if (gid)
        r.votes = votes.flatMap(({ sid, ...v }) => (sid === r.id ? [v] : []));
    }
    return rows;
  },
);
route(
  "POST vote",
  z.strictObject({
    id,
    choice: z.enum(["За", "Против", "Обсудить", "Снять"]),
    note: z.string().max(500),
    revision: z.number().int().optional(),
  }),
  async (d, u) => {
    const s = await saved(d.id, u.id);
    check(s.gid);
    if (d.choice === "Снять") {
      await query(sql`delete from vote where sid=${s.id} and uid=${u.id}`);
      return;
    }
    if (s.lid)
      await one(
        sql`select id from listing where id=${s.lid} and revision=${d.revision || 0} and state='Опубликовано' and expires>now()`,
      );
    await query(
      sql`insert into vote values(${s.id},${u.id},${d.choice},${d.note},${d.revision || null}::int) on conflict(sid,uid) do update set choice=excluded.choice,note=excluded.note,revision=excluded.revision`,
    );
  },
);
route(
  "POST tracking",
  z.strictObject({
    id,
    action: z.enum([
      "Связались",
      "Просмотр запланирован",
      "Посмотрели",
      "Отказ",
      "Съехались",
    ]),
  }),
  async (d, u) => {
    const s = await saved(d.id, u.id);
    const steps = [
      "Сохранено",
      "Связались",
      "Просмотр запланирован",
      "Посмотрели",
      "Съехались",
    ];
    check(
      s.url &&
        !["Отказ", "Съехались", "Архив"].includes(s.tracking) &&
        (d.action === "Отказ" ||
          steps[Math.max(0, steps.indexOf(s.tracking)) + 1] === d.action),
    );
    await query(
      sql`update saved set tracking=${d.action},track_version=track_version+1 where id=${s.id}`,
    );
    await stageLog(s.id, u.id, d.action);
  },
);
route(
  "GET compare",
  z.strictObject({
    ids: z
      .string()
      .max(110)
      .transform((v) => v.split(","))
      .pipe(z.array(id).min(1).max(3)),
    group: z.literal("1").optional(),
  }),
  async (d, u) => {
    const t = d.group ? await membership(u.id) : null;
    const pricing = t ? await plans(t.id) : null;
    const profiles = t
      ? (await roster(t.id)).map((p) => ({ ...p.profile, id: p.id }))
      : [];
    const rows = await query(
      sql`select ${columns},s.id sid from saved s join listing l on l.id=s.lid where s.id=any(${d.ids}::text[]) and ${t ? sql`s.gid=${t.id}` : sql`s.gid is null and s.uid=${u.id}`} and l.state='Опубликовано' and l.expires>now() order by l.rent,l.id limit 3`,
    );
    const external = await query(
      sql`select s.id,s.url,s.title,s.price,s.ext,s.ext_version from saved s where s.url is not null and s.id=any(${d.ids}::text[]) and ${t ? sql`s.gid=${t.id}` : sql`s.gid is null and s.uid=${u.id}`}`,
    );
    rows.push(...external.map(externalCard));
    rows.sort((a, b) => a.rent - b.rent);
    check(rows.length === d.ids.length, "Один из вариантов недоступен", 404);
    return Promise.all(
      rows.map(async (l) => ({
        ...card(l, profiles, pricing?.get(l.id)),
        votes: t
          ? await query(
              sql`select a.name,v.choice,v.revision from vote v join account a on v.uid=a.id where sid=${l.sid} limit 3`,
            )
          : [],
        request: t
          ? await first(
              sql`select state,cardinality(approvals) approvals from request where gid=${t.id} and lid=${l.id} and not done`,
            )
          : null,
      })),
    );
  },
);

route(
  "POST discussion",
  z.strictObject({ id, body: z.string().trim().min(1).max(1500) }),
  async (d, u) => {
    const s = await saved(d.id, u.id);
    check(s.gid);
    return one(
      sql`insert into discussion(sid,uid,body) values(${s.id},${u.id},${d.body}) returning id`,
    );
  },
);
route("GET discussion", z.strictObject({ id, page }), async (d, u) => {
  const s = await saved(d.id, u.id);
  check(s.gid);
  return query(
    sql`select c.id,a.name,c.body,c.created from discussion c join account a on a.id=c.uid join member m on m.uid=${u.id} and m.gid=${s.gid} where c.created>m.joined and c.sid=${d.id} order by c.id desc limit 20 offset ${20 * d.page}`,
  );
});
route(
  "GET decisions",
  z.strictObject({ id: id.optional(), page }),
  async (d, u) => {
    const t = await membership(u.id);
    return query(
      sql`select d.id,d.kind,d.created,d.snapshot->>'body' body,d.snapshot->>'choice' choice,d.snapshot->>'note' note,d.snapshot->>'version' version,jsonb_array_length(coalesce(d.snapshot->'approvals','[]')) approvals,d.snapshot->'shares' shares,d.snapshot->'extras' extras from decision d join member m on m.gid=d.gid and m.uid=${u.id} where d.created>m.joined and d.gid=${t.id} and ${d.id ? sql`d.sid=${d.id}` : sql`d.kind='agreement'`} order by d.id desc limit 20 offset ${20 * d.page}`,
    );
  },
);

route(
  "POST saved/label",
  z.strictObject({
    id,
    folder: z.string().trim().max(80),
    tags: z.string().trim().max(150),
    private_note: z.string().trim().max(1000),
  }),
  async (d, u) => {
    await saved(d.id, u.id);
    await query(
      sql`insert into saved_label values(${d.id},${u.id},${d.folder},${d.private_note},${d.tags}) on conflict(sid,uid) do update set folder=excluded.folder,tags=excluded.tags,note=excluded.note`,
    );
  },
);
async function stageLog(sid: string, uid: string, stage: string) {
  await query(
    sql`insert into stage_event(sid,actor,stage,epoch) select s.id,${uid},${stage},t.epoch from saved s left join team t on t.id=s.gid where s.id=${sid}`,
  );
}
route("GET stages", byId, async (d, u) => {
  await saved(d.id, u.id);
  return query(
    sql`select e.stage,e.created,a.name from stage_event e join saved s on s.id=e.sid join account a on a.id=e.actor left join team t on t.id=s.gid where e.sid=${d.id} and e.epoch is not distinct from t.epoch order by e.id desc limit 30`,
  );
});
route(
  "POST stages",
  z.strictObject({
    id,
    version: z.number().int(),
    stage: z
      .enum([
        "Сохранено",
        "Изучается",
        "Обсуждение с группой",
        "Связаться",
        "Решение",
        "Отклонено",
        "Архив",
      ])
      .optional(),
    deadline: z.iso.date().optional(),
    responsible: id.optional(),
  }),
  async (d, u) => {
    const s = await saved(d.id, u.id);
    const members = s.gid ? (await roster(s.gid)).map((m) => m.id) : [u.id];
    check(!d.responsible || members.includes(d.responsible));
    if (d.stage)
      check(
        (s.url || s.lid) &&
          !(await first(
            sql`select id from request where lid=${s.lid} and ${u.id}=any(participants) and gid is not distinct from ${s.gid}::text and (not done or state='Заселились')`,
          )),
        "Этап определяет заявка",
      );
    await one(
      sql`update saved set tracking=${d.stage ?? s.tracking},deadline=${d.deadline ?? null}::date,responsible=${d.responsible ?? null},reminded=false,track_version=track_version+1 where id=${d.id} and track_version=${d.version}::int returning id`,
    );
    await stageLog(
      s.id,
      u.id,
      (d.stage ?? "План обновлён") + (d.deadline ? " · " + d.deadline : ""),
    );
    if (d.responsible && d.responsible !== u.id)
      await notify([d.responsible], "Вы отвечаете за вариант жилья", "/group");
  },
);
