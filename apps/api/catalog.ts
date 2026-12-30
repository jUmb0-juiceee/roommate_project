import { z } from "zod";
import { route, byId, id, page } from "./routes";
import { one, query, check, first, sql, notify, Row } from "./db";
import { assets, area } from "./identity";
import { stopRequests, roster, membership, summary } from "./groups";
import { money, text, optional, yes } from "../../packages/contracts";
import { publishGroup } from "./watch";
import { cost } from "./cost";
const count = z.coerce.number().int().min(1).max(20);
const kind = z.enum(["Квартира", "Комната", "Место"]);
const details = z
  .strictObject({
    description: z.string().trim().min(5).max(3000),
    role: z.enum(["Собственник", "Представитель", "Жилец"]),
    floor: optional(z.coerce.number().int().min(1).max(200)),
    floors: optional(z.coerce.number().int().min(1).max(200)),
    bath: optional(z.enum(["Раздельный", "Совмещённый"])),
    guestPolicy: z.string().max(100).optional(),
    washer: optional(z.enum(yes)),
    dishwasher: optional(z.enum(yes)),
    internet: optional(z.enum(yes)),
    desk: optional(z.enum(yes)),
    balcony: optional(z.enum(yes)),
    lift: optional(z.enum(yes)),
    parking: optional(z.enum(yes)),
    bike: optional(z.enum(yes)),
    metro: z.string().max(80).optional(),
    location: z.string().max(120).optional(),
    rooms: optional(count),
    area: optional(z.coerce.number().min(1).max(3000)),
    months: z.coerce.number().int().min(1).max(120),
    furniture: z.enum(yes),
    pet: z.enum(yes),
    smoke: z.enum(yes),
    sharing: z.enum(["Да", "Нет", "Уточнить"]),
    contact: text,
    utilities: z.enum(["Включены", "Отдельно", "Неизвестно"]),
    utility: optional(money),
    deposit: optional(money),
    fee: z.enum(["Нет", "Процент", "Сумма", "Неизвестно"]),
    amount: optional(money),
    regular: money,
    once: money,
    rights: z.literal("on"),
    permission: z.literal("on").optional(),
  })
  .refine(
    (d) =>
      (d.utilities !== "Отдельно" || typeof d.utility === "number") &&
      (!["Процент", "Сумма"].includes(d.fee) ||
        (typeof d.amount === "number" &&
          (d.fee !== "Процент" || d.amount <= 100))) &&
      (d.role !== "Жилец" || d.permission === "on"),
  );
const listing = z.strictObject({
  id: id.optional(),
  revision: count.or(z.number().int().positive()).optional(),
  city: text,
  district: text,
  title: text,
  kind,
  rent: money.min(1),
  capacity: count,
  available: z.iso.date(),
  photos: z.array(id).max(8),
  details,
});
route("POST listings", listing, saveListing);
async function saveListing(d: z.output<typeof listing>, u: Row) {
  await assets(d.photos, u.id);
  await area(d.city, [d.district]);
  const json = JSON.stringify(d.details);
  if (!d.id)
    return one(
      sql`insert into listing(owner,city,district,title,kind,rent,capacity,available,details,photos) values(${u.id},${d.city},${d.district},${d.title},${d.kind},${d.rent}::int,${d.capacity}::int,${d.available}::date,${json}::jsonb,${d.photos}::text[]) returning id`,
    );
  const r = await one(
    sql`update listing set city=${d.city},district=${d.district},title=${d.title},kind=${d.kind},rent=${d.rent}::int,capacity=${d.capacity}::int,available=${d.available}::date,details=${json}::jsonb,photos=${d.photos}::text[],revision=revision+1,reason=null,state=case when state in ('Опубликовано','На проверке') then 'На проверке' else 'Черновик' end,updated=now() where id=${d.id} and owner=${u.id} and revision=${d.revision || 0} returning id`,
  );
  await stopRequests(sql`r.lid=${d.id}`, "Изменились условия объявления");
  return r;
}
route(
  "POST listings/action",
  z.strictObject({
    id,
    action: z.enum(["На проверке", "Пауза", "Архив", "Продлить"]),
  }),
  async ({ id, action }, u) => {
    const l = await one(
      sql`select state from listing where owner=${u.id} and id=${id}`,
    );
    if (action === "Продлить") {
      check(l.state === "Опубликовано");
      await query(
        sql`update listing set expires=now()+interval '30 days',updated=now() where id=${id}`,
      );
    } else {
      check(
        action !== "На проверке" ||
          !["На проверке", "Опубликовано"].includes(l.state),
      );
      await query(
        sql`update listing set state=${action},updated=now(),reason=null where id=${id}`,
      );
      await stopRequests(sql`r.lid=${id}`, "Объявление снято");
    }
  },
);
export const columns = sql`l.id,l.city,l.district,l.kind,l.title,l.rent,l.capacity,l.available::text,l.photos,l.details,l.updated,l.revision,l.expires,l.state,(l.state='Опубликовано' and l.expires>now()) live`;
const filter = z.strictObject({
  page,
  id: id.optional(),
  city: text.optional(),
  district: text.optional(),
  kind: kind.optional(),
  metro: text.optional(),
  surface: money.optional(),
  areaMax: money.optional(),
  monthly: money.optional(),
  withPhoto: z.literal("Да").optional(),
  equipment: z
    .enum([
      "washer",
      "dishwasher",
      "internet",
      "desk",
      "balcony",
      "lift",
      "parking",
      "bike",
    ])
    .optional(),
  months: count.optional(),
  min: money.optional(),
  max: money.optional(),
  rooms: count.optional(),
  n: count.max(3).optional(),
  date: z.iso.date().optional(),
  pet: text.optional(),
  smoke: text.optional(),
  sharing: text.optional(),
  sort: text.optional(),
  q: text.optional(),
  group: z.literal("Да").optional(),
  state: text.optional(),
});
export async function plans(gid: string) {
  const rows = await query(
    sql`select s.lid,a.revision,a.shares,a.extras,a.approvals from saved s join allocation a on a.sid=s.id join listing l on l.id=s.lid and l.revision=a.revision where s.gid=${gid}`,
  );
  return new Map(rows.map((p) => [p.lid, p]));
}
export function card(l: Row, profiles: Row[] = [], plan?: Row) {
  return {
    ...l,
    costs: Array.from({ length: Math.min(3, l.capacity) }, (_, i) =>
      cost(
        l,
        i + 1,
        i + 1 === profiles.length ? profiles : [],
        i + 1 === profiles.length ? plan : undefined,
      ),
    ),
    occupants: profiles.length || 1,
  };
}
for (const scope of ["listings", "my/listings", "admin/listings"])
  route(
    "GET " + scope,
    filter,
    async (f, u) => {
      const own = scope === "my/listings",
        staff = scope === "admin/listings";
      const team = f.group ? await membership(u.id || "") : null;
      const pricing = team ? await plans(team.id) : null;
      const group = team ? await roster(team.id) : [];
      const s = group.length ? summary(group) : null;
      if (s) check(!s.conflict, "Участникам нужно согласовать условия");
      const agreed =
        team?.limits && team.agreed.length === group.length
          ? team.limits
          : null;
      const n = s ? group.length : f.n || 1;
      const rows =
        await query(sql`select ${columns},l.owner=${u.id || ""} mine ${own || staff ? sql`,reason,owner` : sql``} from listing l where
 ${own ? sql`owner=${u.id}` : staff ? sql`state=${f.state || "На проверке"}` : sql`state='Опубликовано' and expires>now()`}
 ${agreed ? sql`and rent*(case when kind='Место' then ${n}::int else 1 end)+(details->>'regular')::int+case when details->>'utilities'='Отдельно' then (details->>'utility')::int else 0 end <= ${agreed.max} ${agreed.district ? sql`and district=${agreed.district}` : sql``}` : sql``}
 ${f.metro ? sql`and lower(details->>'metro')=lower(${f.metro})` : sql``}${f.surface ? sql`and nullif(details->>'area','')::numeric>=${f.surface}` : sql``}${f.months ? sql`and (details->>'months')::int<=${f.months}` : sql``}
 ${f.areaMax ? sql`and nullif(details->>'area','')::numeric<=${f.areaMax}` : sql``}
 ${f.monthly ? sql`and details->>'utilities'<>'Неизвестно' and known_monthly(l,${n}::int)<=${f.monthly}` : sql``}
 ${f.withPhoto ? sql`and cardinality(photos)>0` : sql``}
 ${f.equipment ? sql`and details->>${f.equipment}::text='Да'` : sql``}
 and capacity>=${n} and rent between ${f.min || 0} and ${f.max ?? 10000000}
 ${f.id ? sql`and id=${f.id}` : sql``}${f.city ? sql`and city=${f.city}` : sql``}${f.kind ? sql`and kind=${f.kind}` : sql``}
 ${f.district ? sql`and district=${f.district}` : sql``}${f.rooms ? sql`and details->>'rooms'=${String(f.rooms)}` : sql``}
 ${f.date ? sql`and available<=${f.date}::date` : sql``}${f.q ? sql`and title ilike ${"%" + f.q + "%"}` : sql``}
 ${f.pet ? sql`and details->>'pet'=${f.pet}` : sql``}${f.smoke ? sql`and details->>'smoke'=${f.smoke}` : sql``}${f.sharing ? sql`and details->>'sharing'=${f.sharing}` : sql``}
 ${s ? sql`and city=${s.city} and available<=${s.end}::date and (details->>'months')::int<=${s.max} and details->>'sharing'<>'Нет' ${group.some((p) => p.profile.pet === "Да") ? sql`and details->>'pet'='Да'` : sql``} ${group.some((p) => p.profile.smoke === "Да") ? sql`and details->>'smoke'='Да'` : sql``} ${group.filter((p) => p.profile.districtRule === "Строго" && p.profile.districts?.length).reduce((q, p) => sql`${q} and district=any(${p.profile.districts}::text[])`, sql``)}` : sql``}
 order by ${f.sort === "Полная стоимость" ? sql`(details->>'utilities'='Неизвестно'),known_monthly(l,${n}::int)` : f.sort === "Дешевле" ? sql`rent asc` : f.sort === "Дороже" ? sql`rent desc` : sql`updated desc`},id limit 20 offset ${f.page * 20}`);
      return rows.map((l) =>
        card(
          l,
          group.map((p) => ({ ...p.profile, id: p.id })),
          pricing?.get(l.id),
        ),
      );
    },
    scope === "listings"
      ? "public"
      : scope === "my/listings"
        ? "user"
        : "staff",
  );
route(
  "POST admin/listings",
  z.strictObject({
    id,
    revision: z.number().int().positive(),
    action: z.enum(["Опубликовано", "Отклонено", "Снято"]),
    reason: text,
  }),
  async (d, u) => {
    const l = await one(
      sql`update listing set state=${d.action},reason=${d.reason},updated=now(),expires=now()+interval '30 days' where id=${d.id} and revision=${d.revision} and owner<>${u.id} and state=${d.action === "Снято" ? "Опубликовано" : "На проверке"} and exists(select from account where id=listing.owner and status='active') returning owner`,
    );
    await query(
      sql`insert into audit(actor,target,action,reason) values(${u.id},${d.id},${d.action},${d.reason})`,
    );
    await notify([l.owner], "Объявление · " + d.action, "/listings");
    if (d.action === "Опубликовано") {
      await searchHits(d.id);
      await publishGroup(d.id);
    }
    if (d.action === "Снято")
      await stopRequests(sql`r.lid=${d.id}`, "Снято модератором");
  },
  "staff",
);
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
const savedFilter = filter.omit({
  id: true,
  state: true,
  group: true,
  page: true,
});
route(
  "POST searches",
  z.strictObject({ name: text, filters: savedFilter }),
  async (d, u) => {
    const { count } = await one(
      sql`select count(*)::int count from search where uid=${u.id}`,
    );
    check(count < 20, "До 20 сохранённых поисков");
    return one(
      sql`insert into search(uid,name,filters) values(${u.id},${d.name},${JSON.stringify(d.filters)}::jsonb) returning id`,
    );
  },
);
route("GET searches", z.strictObject({ page }), async (f, u) =>
  query(
    sql`select id,name,enabled,filters from search where not people and uid=${u.id} order by created desc,id limit 20 offset ${f.page * 20}`,
  ),
);
route("POST searches/remove", byId, async (d, u) =>
  one(sql`delete from search where id=${d.id} and uid=${u.id} returning id`),
);
async function searchHits(lid: string) {
  await query(sql`with hits as (
 insert into search_hit(sid,lid)
 select s.id,l.id from search s join account a on s.uid=a.id cross join listing l
 where l.id=${lid} and a.id<>l.owner and a.status='active'
 and not ('Поиски'=any(a.muted))
 and (not(filters?'monthly') or (l.details->>'utilities'<>'Неизвестно' and known_monthly(l,coalesce((filters->>'n')::int,1))<=(filters->>'monthly')::int))
 and (not(filters?'withPhoto') or cardinality(l.photos)>0)
 and (not(filters?'equipment') or l.details->>(filters->>'equipment')='Да')
 and (not(filters?'areaMax') or nullif(l.details->>'area','')::numeric<=(filters->>'areaMax')::int)
 and (not(filters?'metro') or lower(l.details->>'metro')=lower(filters->>'metro'))
 and (not(filters?'surface') or nullif(l.details->>'area','')::numeric>=(filters->>'surface')::int)
 and (not(filters?'months') or (l.details->>'months')::int<=(filters->>'months')::int)
 and s.enabled and not s.people and l.city=coalesce(filters->>'city',l.city) and l.kind=coalesce(filters->>'kind',l.kind)
 and l.district=coalesce(filters->>'district',l.district)
 and l.rent between coalesce((filters->>'min')::int,0) and coalesce((filters->>'max')::int,10000000)
 and l.capacity>=coalesce((filters->>'n')::int,1) and l.available<=coalesce((filters->>'date')::date,l.available)
 and (not (filters?'rooms') or l.details->>'rooms'=filters->>'rooms')
 and (not (filters?'pet') or l.details->>'pet'=filters->>'pet')
 and (not (filters?'smoke') or l.details->>'smoke'=filters->>'smoke')
 and (not (filters?'sharing') or l.details->>'sharing'=filters->>'sharing')
 and l.title ilike '%' || coalesce(filters->>'q','') || '%'
 on conflict do nothing returning sid,lid)
 insert into notice(uid,body,path) select s.uid,'Новое жильё · '||s.name,'/housing?id='||h.lid from hits h join search s on s.id=h.sid`);
}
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

import { parseCsv } from "./csv";
import { csvHeader } from "../../packages/contracts/import";
import { createHash } from "node:crypto";
route(
  "POST listings/import",
  z.strictObject({
    csv: z.string().min(1).max(200000),
    apply: z.boolean(),
    rights: z.literal(true),
  }),
  async (d, u) => {
    check(Buffer.byteLength(d.csv) <= 200000, "Файл больше 200 КБ", 413);
    const [titles, ...lines] = parseCsv(d.csv);
    const header = titles.join(";");
    check(
      header === csvHeader && lines.length > 0 && lines.length <= 50,
      "Используйте шаблон и от 1 до 50 строк",
      422,
    );
    const seen = new Set<string>();
    const reports = [];
    const cities = await query(sql`select id,districts from city limit 100`);
    for (const [i, line] of lines.entries()) {
      const cells = line;
      const [
        source,
        title,
        description,
        city,
        district,
        kind,
        rent,
        capacity,
        available,
        months,
        furniture,
        pet,
        smoke,
        sharing,
        role,
      ] = cells;
      const report = { line: i + 2, source, title, status: "", error: "" };
      reports.push(report);
      const parsed = listing.safeParse({
        title,
        city,
        district,
        kind,
        rent,
        capacity,
        available,
        photos: [],
        details: {
          description,
          months,
          furniture,
          pet,
          smoke,
          sharing,
          role,
          rights: "on",
          permission: "on",
          contact: "Чат платформы",
          utilities: "Неизвестно",
          fee: "Неизвестно",
          regular: 0,
          once: 0,
        },
      });
      if (
        cells.length !== 15 ||
        !/^[-a-zA-Z0-9_]{1,60}$/.test(source) ||
        seen.has(source)
      ) {
        report.error = "Проверьте число полей, кавычки и уникальность sourceId";
        continue;
      }
      seen.add(source);
      if (!parsed.success) {
        report.error = parsed.error.issues
          .map((x) => x.path.join("."))
          .join(", ");
        continue;
      }
      if (
        !cities.some((c) => c.id === city && c.districts.includes(district))
      ) {
        report.error = "Город или район";
        continue;
      }
      const hash = createHash("sha256")
        .update(JSON.stringify(parsed.data))
        .digest("hex");
      const old = await first(
        sql`select i.lid,i.fingerprint,l.revision from listing_import i join listing l on i.lid=l.id where i.uid=${u.id} and i.source=${source} and l.owner=${u.id} for update`,
      );
      if (old?.fingerprint === hash) {
        report.status = "Без изменений";
        continue;
      }
      report.status = old ? "Обновление" : "Новое";
      if (!d.apply) continue;
      const l = await saveListing(
        { ...parsed.data, id: old?.lid, revision: old?.revision },
        u,
      );
      await query(
        sql`update listing set state='На проверке' where id=${l.id} and owner=${u.id}`,
      );
      await query(
        sql`insert into listing_import(uid,source,lid,fingerprint) values(${u.id},${source},${l.id},${hash}) on conflict(uid,source) do update set fingerprint=excluded.fingerprint,attested=now()`,
      );
    }
    if (d.apply)
      check(!reports.some((r) => r.error), "Есть ошибки. Импорт отменён", 422);
    if (d.apply)
      await query(
        sql`insert into import_log(uid,reports) values(${u.id},${JSON.stringify(reports)}::jsonb)`,
      );
    return { reports };
  },
);
route("POST listings/copy", byId, async (d, u) =>
  one(
    sql`insert into listing(owner,city,district,title,kind,rent,capacity,available,details,photos) select owner,city,district,title,kind,rent,capacity,available,details,photos from listing where owner=${u.id} and id=${d.id} returning id`,
  ),
);
route(
  "POST searches/toggle",
  z.strictObject({ id, enabled: z.boolean(), name: text }),
  async (d, u) =>
    one(
      sql`update search set enabled=${d.enabled},name=${d.name} where id=${d.id} and uid=${u.id} returning id`,
    ),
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
route("GET imports", z.strictObject({ page }), async (d, u) =>
  query(
    sql`select id,created,reports from import_log where uid=${u.id} order by id desc limit 20 offset ${20 * d.page}`,
  ),
);
route("POST listings/view", byId, async (d, u) => {
  await query(sql`insert into listing_view(lid,uid) select id,${u.id} from listing where id=${d.id} and state='Опубликовано' and expires>now() and owner<>${u.id}
 on conflict(lid,uid) do update set views=listing_view.views+1,visited=now() where listing_view.visited<now()-interval '30 minutes'`);
});
route("GET listings/recent", z.strictObject({ page }), async (d, u) =>
  query(
    sql`select l.id,l.title,l.rent,v.visited from listing_view v join listing l on l.id=v.lid where v.uid=${u.id} and l.state='Опубликовано' and l.expires>now() order by visited desc,l.id limit 20 offset ${d.page * 20}`,
  ),
);
route("GET listings/stats", byId, async (d, u) =>
  one(
    sql`select (select sum(views)::int from listing_view where lid=l.id) views,(select count(*)::int from listing_view where lid=l.id) visitors,(select count(*)::int from saved where lid=l.id) saves,(select count(*)::int from request where lid=l.id and submitted) applications,(select count(*)::int from request where lid=l.id and submitted and done) finished,(select count(*)::int from request where lid=l.id and state='Просмотр подтверждён' and not done) confirmed from listing l where l.owner=${u.id} and l.id=${d.id}`,
  ),
);
route("GET listings/prices", byId, async (d) =>
  query(
    sql`select p.created,p.rent from published_price p join listing l on l.id=p.lid where p.lid=${d.id} and l.state='Опубликовано' and l.expires>now() order by p.revision desc limit 30`,
  ),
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
