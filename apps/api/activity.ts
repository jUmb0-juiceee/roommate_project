import { z } from "zod";
import { route, page } from "./routes";
import { query, sql, check } from "./db";
const names: Record<string, string> = {
  "auth/register": "Регистрация",
  "auth/login": "Вход",
  profile: "Анкета",
  interests: "Интересы",
  "messages/send": "Сообщения",
  "groups/respond": "Ответы на приглашения",
  "groups/invite": "Приглашения",
  listings: "Изменения объявлений",
  applications: "Новые заявки",
  "applications/action": "Действия с заявками",
  "admin/listings": "Модерация жилья",
  "saved/add": "Добавления в избранное",
  reports: "Жалобы",
  vote: "Голосования",
  agreement: "Договорённости",
  bookmarks: "Внешние ссылки",
};
export async function activity(
  path: string,
  u: { id?: string },
  result: unknown,
) {
  const name = names[path.slice(5)];
  if (!name) return;
  const uid = path.startsWith("POST auth/")
    ? z.object({ id: z.uuid() }).parse(result).id
    : u.id;
  await query(sql`insert into activity(uid,action) values(${uid},${name})`);
}
route("GET activity", z.strictObject({ page }), async (f, u) =>
  query(
    sql`select id,action,created from activity where uid=${u.id} order by id desc limit 20 offset ${f.page * 20}`,
  ),
);
route(
  "GET admin/analytics",
  z.strictObject({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    csv: z.literal("1").optional(),
  }),
  async (f, u, req, res) => {
    check(!f.from || !f.to || f.from <= f.to, "Проверьте даты");
    const rows = await query(
      sql`select action,count(*)::int events,count(distinct uid)::int users from activity where not demo and created >= ${f.from || "2000-01-01"}::date and created<${f.to || "9999-12-30"}::date+1 group by action order by count(*) desc,action limit 50`,
    );
    if (f.csv)
      res
        .attachment("activity.csv")
        .type("text/csv")
        .send(
          "\uFEFF" +
            [
              "Действие,События,Участники",
              ...rows.map((r) => [r.action, r.events, r.users].join(",")),
            ].join("\r\n"),
        );
    else return rows;
  },
  "admin",
);

route(
  "GET admin/retention",
  z.strictObject({}),
  async () => {
    const totals = await query(
      sql`select count(distinct uid) filter(where created>=current_date)::int daily,count(distinct uid) filter(where created>=current_date-6)::int weekly,count(distinct uid)::int monthly from activity where not demo and created>=current_date-29`,
    );
    const days =
      await query(sql`with cohort as (select uid,min(created)::date joined from activity where not demo and action='Регистрация' and uid is not null group by uid)
 select d,count(*)::int eligible,count(*) filter(where exists(select from activity a where not a.demo and a.uid=c.uid and a.created>=c.joined+d and a.created<c.joined+d+1))::int returned from cohort c cross join unnest(array[1,7,30]) d where c.joined+d<current_date group by d order by d`);
    return { ...totals[0], days };
  },
  "admin",
);

route(
  "GET admin/stages",
  z.strictObject({}),
  async () =>
    query(
      sql`select m.stage,count(*)::int users,round(avg(extract(epoch from (m.created-r.created))/3600)::numeric,1)::float hours from milestone m join milestone r on r.uid=m.uid and r.stage='Регистрация' where m.uid not like 'aaaa0000-0000-4000-8000-%' group by m.stage order by min(m.created),m.stage`,
    ),
  "admin",
);
