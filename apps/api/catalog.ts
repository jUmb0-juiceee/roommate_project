import "./listing-import";
import "./shortlist";
import { z } from "zod";
import { route, byId, id, page } from "./routes";
import { one, query, check, sql, notify } from "./db";

import { stopRequests, roster, membership, summary } from "./groups";
import { text } from "../../packages/contracts";
import { publishGroup } from "./watch";
import { columns, filter, plans, card } from "./catalog-read";
import { listing, saveListing } from "./listing-write";
route("POST listings", listing, saveListing);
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
  "POST searches/toggle",
  z.strictObject({ id, enabled: z.boolean(), name: text }),
  async (d, u) =>
    one(
      sql`update search set enabled=${d.enabled},name=${d.name} where id=${d.id} and uid=${u.id} returning id`,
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
