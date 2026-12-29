import { z } from "zod";
import { route, byId, id, page } from "./routes";
import { one, query, check, first, sql, notify, Row } from "./db";
import { assets, area } from "./identity";
import { stopRequests, roster, membership, summary } from "./groups";
import { money, text, optional, yes } from "../../packages/contracts";
import { cost } from "./cost";
const count = z.coerce.number().int().min(1).max(20);
const kind = z.enum(["Квартира", "Комната", "Место"]);
const details = z
  .strictObject({
    description: z.string().trim().min(5).max(3000),
    role: z.enum(["Собственник", "Представитель", "Жилец"]),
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
route("POST listings", listing, async (d, u) => {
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
});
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
export function card(l: Row, profiles: Row[] = []) {
  return {
    ...l,
    costs: Array.from({ length: Math.min(3, l.capacity) }, (_, i) =>
      cost(l, i + 1, i + 1 === profiles.length ? profiles : []),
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
      const group = f.group
        ? await roster((await membership(u.id || "")).id)
        : [];
      const s = group.length ? summary(group) : null;
      if (s) check(!s.conflict, "Участникам нужно согласовать условия");
      const n = s ? group.length : f.n || 1;
      const rows =
        await query(sql`select ${columns},l.owner=${u.id || ""} mine ${own || staff ? sql`,reason,owner` : sql``} from listing l where
 ${own ? sql`owner=${u.id}` : staff ? sql`state=${f.state || "На проверке"}` : sql`state='Опубликовано' and expires>now()`}
 and capacity>=${n} and rent between ${f.min || 0} and ${f.max ?? 10000000}
 ${f.id ? sql`and id=${f.id}` : sql``}${f.city ? sql`and city=${f.city}` : sql``}${f.kind ? sql`and kind=${f.kind}` : sql``}
 ${f.district ? sql`and district=${f.district}` : sql``}${f.rooms ? sql`and details->>'rooms'=${String(f.rooms)}` : sql``}
 ${f.date ? sql`and available<=${f.date}::date` : sql``}${f.q ? sql`and title ilike ${"%" + f.q + "%"}` : sql``}
 ${f.pet ? sql`and details->>'pet'=${f.pet}` : sql``}${f.smoke ? sql`and details->>'smoke'=${f.smoke}` : sql``}${f.sharing ? sql`and details->>'sharing'=${f.sharing}` : sql``}
 ${s ? sql`and city=${s.city} and available<=${s.end}::date and (details->>'months')::int<=${s.max} and details->>'sharing'<>'Нет' and rent*(case when kind='Место' then ${n}::int else 1 end)<=${s.budget} ${s.districts.length ? sql`and district=any(${s.districts}::text[])` : sql``}` : sql``}
 order by ${f.sort === "Дешевле" ? sql`rent asc` : f.sort === "Дороже" ? sql`rent desc` : sql`updated desc`},id limit 20 offset ${f.page * 20}`);
      return rows.map((l) =>
        card(
          l,
          group.map((p) => p.profile),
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
    if (d.action === "Опубликовано") await searchHits(d.id);
    if (d.action === "Снято")
      await stopRequests(sql`r.lid=${d.id}`, "Снято модератором");
  },
  "staff",
);
export const url = z
  .url({ protocol: /^https?$/ })
  .max(1500)
  .transform((v) => {
    const u = new URL(v);
    u.hash = "";
    return u.href;
  })
  .refine((v) => !new URL(v).username && !new URL(v).password);
route(
  "POST bookmarks",
  z.strictObject({
    id: id.optional(),
    url,
    title: text,
    price: money.min(1),
    note: z.string().max(800),
  }),
  async (d, u) => {
    if (d.id)
      return one(
        sql`update saved set title=${d.title},price=${d.price}::int,note=${d.note},url=${d.url} where uid=${u.id} and gid is null and id=${d.id} and url is not null returning id`,
      );
    return one(
      sql`insert into saved(uid,url,title,price,note) values(${u.id},${d.url},${d.title},${d.price}::int,${d.note}) returning id`,
    );
  },
);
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
        sql`insert into saved(uid,gid,url,title,price,note) select uid,${gid},url,title,price,note from saved where id=${d.id} and uid=${u.id} and gid is null and url is not null returning id`,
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
route("POST saved/remove", byId, async ({ id }, u) => {
  const s = await saved(id, u.id);
  check(s.uid === u.id || s.leader === u.id);
  await query(sql`delete from saved where id=${id}`);
});
route(
  "GET saved",
  z.strictObject({ page, group: z.literal("1").optional() }),
  async (f, u) => {
    const gid = f.group ? (await membership(u.id)).id : null;
    const ps = gid ? (await roster(gid)).map((p) => p.profile) : [];
    const rows = await query(
      sql`select s.id,s.uid,s.url,s.title,s.price,s.note,s.tracking,s.lid,s.revision,a.name from saved s join account a on a.id=s.uid where ${gid ? sql`s.gid=${gid}` : sql`s.uid=${u.id} and s.gid is null`} order by s.id limit 20 offset ${f.page * 20}`,
    );
    for (const r of rows) {
      if (r.lid) {
        const l = await one(
          sql`select ${columns},owner=${u.id} mine from listing l where id=${r.lid}`,
        );
        r.listing = l.live
          ? card(l, ps)
          : { id: l.id, title: l.title, live: false };
      }
      if (gid)
        r.votes = await query(
          sql`select v.uid,a.name,v.choice,v.note,v.revision from vote v join account a on a.id=v.uid where sid=${r.id} limit 3`,
        );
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
        steps.slice(0, 4).includes(s.tracking) &&
        (d.action === "Отказ" ||
          steps[steps.indexOf(s.tracking) + 1] === d.action),
    );
    await query(sql`update saved set tracking=${d.action} where id=${s.id}`);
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
    sql`select id,name,filters from search where uid=${u.id} order by created desc,id limit 20 offset ${f.page * 20}`,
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
 and l.city=coalesce(filters->>'city',l.city) and l.kind=coalesce(filters->>'kind',l.kind)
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
    const profiles = t ? (await roster(t.id)).map((p) => p.profile) : [];
    const rows = await query(
      sql`select ${columns},s.id sid from saved s join listing l on l.id=s.lid where s.id=any(${d.ids}::text[]) and ${t ? sql`s.gid=${t.id}` : sql`s.gid is null and s.uid=${u.id}`} and l.state='Опубликовано' and l.expires>now() order by l.rent,l.id limit 3`,
    );
    check(rows.length === d.ids.length, "Один из вариантов недоступен", 404);
    return Promise.all(
      rows.map(async (l) => ({
        ...card(l, profiles),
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
