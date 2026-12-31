import { z } from "zod";
import { route, page, empty } from "./routes";
import { query, one, first, sql } from "./db";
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
  z.strictObject({ id: z.coerce.number().int().nonnegative().optional() }),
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

route("POST notifications/clear", empty, async (_, u) => {
  await query(sql`delete from notice where uid=${u.id} and seen`);
});
