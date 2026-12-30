import { z } from "zod";
import { hash, verify } from "argon2";
import { route, byId, empty, page, id } from "./routes";
import { one, query, sql, check, notify } from "./db";
import { membership, roster } from "./groups";
const password = z.string().min(12).max(128);
route(
  "POST auth/password",
  z.strictObject({ current: password, password }),
  async (d, u) => {
    const a = await one(
      sql`select hash from account where id=${u.id} for update`,
    );
    check(await verify(a.hash, d.current), "Неверный текущий пароль", 403);
    check(d.current !== d.password, "Выберите другой пароль");
    const next = await hash(d.password);
    await query(sql`update account set hash=${next} where id=${u.id}`);
    await query(
      sql`delete from session where uid=${u.id} and token<>${u.token}`,
    );
  },
);
const pages = z.strictObject({ page });
route("GET sessions", pages, async (f, u) =>
  query(
    sql`select id,created,expires,token=${u.token} current_session from session where uid=${u.id} and expires>now() order by created desc,id limit 20 offset ${f.page * 20}`,
  ),
);
route("POST sessions/revoke", byId, async (d, u) =>
  one(
    sql`delete from session where uid=${u.id} and id=${d.id} and token<>${u.token} returning id`,
  ),
);
route("GET preferences", empty, async (_, u) =>
  one(sql`select muted from account where id=${u.id}`),
);
route(
  "POST preferences",
  z.strictObject({
    muted: z
      .array(z.enum(["Сообщения", "Поиски", "Интересы", "Группа", "Заявки"]))
      .max(5),
  }),
  async (d, u) => {
    await query(
      sql`update account set muted=${[...new Set(d.muted)]}::text[] where id=${u.id}`,
    );
  },
);
const body = z.string().trim().min(3).max(2000);
route(
  "POST feedback",
  z.strictObject({
    body,
    category: z
      .enum([
        "Ошибка",
        "Предложение",
        "Интерфейс",
        "Поиск",
        "Заявка",
        "Отзыв",
        "Другое",
        "",
      ])
      .optional(),
  }),
  async (d, u) =>
    one(
      sql`insert into feedback(uid,body,category) values(${u.id},${d.body},${d.category || "Другое"}) returning id`,
    ),
);
route("GET feedback", pages, async (f, u) =>
  query(
    sql`select id,body,response,created,category,closed,(select jsonb_agg(jsonb_build_object('staff',staff,'body',t.body) order by t.id) from ticket_reply t where t.ticket=f.id) replies from feedback f where uid=${u.id} order by created desc,id limit 20 offset ${f.page * 20}`,
  ),
);
route(
  "GET admin/feedback",
  pages,
  async (f) =>
    query(
      sql`select id,body,created,category,response,closed,(select jsonb_agg(jsonb_build_object('staff',staff,'body',t.body) order by t.id) from ticket_reply t where t.ticket=f.id) replies from feedback f where not closed order by (response is not null),created,id limit 20 offset ${f.page * 20}`,
    ),
  "admin",
);
route(
  "POST admin/feedback",
  z.strictObject({ id, body }),
  async (d, u) => {
    const f = await one(
      sql`update feedback set response=${d.body} where id=${d.id} and response is null and not closed returning uid`,
    );
    await query(
      sql`insert into audit(actor,target,action,reason) values(${u.id},${d.id},'Обратная связь','Отправлен ответ')`,
    );
    await query(
      sql`insert into ticket_reply(ticket,staff,body) values(${d.id},true,${d.body})`,
    );
    await notify([f.uid], "Ответ поддержки", "/blocks");
  },
  "admin",
);
route("GET agreement", empty, async (_, u) => {
  const g = await membership(u.id);
  return one(
    sql`select coalesce(a.version,0) version,coalesce(body,'') body,coalesce(approvals,'{}') approvals from team t left join agreement a on a.gid=t.id where t.id=${g.id}`,
  );
});
route(
  "POST agreement",
  z.strictObject({ version: z.number().int().nonnegative(), body }),
  async (d, u) => {
    const g = await membership(u.id);
    await one(
      sql`insert into agreement(gid,body) values(${g.id},${d.body}) on conflict(gid) do update set body=excluded.body,version=agreement.version+1,approvals='{}' where agreement.version=${d.version} returning gid`,
    );
    await notify(
      (await roster(g.id)).filter((m) => m.id !== u.id).map((m) => m.id),
      "Новая версия договорённостей",
      "/group",
    );
  },
);
route(
  "POST agreement/approve",
  z.strictObject({ version: z.number().int().positive() }),
  async (d, u) => {
    const g = await membership(u.id);
    return one(
      sql`update agreement set approvals=array_append(approvals,${u.id}) where gid=${g.id} and version=${d.version} and not (${u.id}=any(approvals)) returning version`,
    );
  },
);

route("POST feedback/add", z.strictObject({ id, body }), async (d, u) => {
  await one(
    sql`update feedback set response=null where id=${d.id} and uid=${u.id} and not closed returning id`,
  );
  await query(
    sql`insert into ticket_reply(ticket,staff,body) values(${d.id},false,${d.body})`,
  );
});
route("POST feedback/close", byId, async (d, u) => {
  const t = await one(
    sql`update feedback set closed=true where id=${d.id} and (uid=${u.id} or ${u.role === "admin"}) and not closed returning uid`,
  );
  if (t.uid !== u.id) await notify([t.uid], "Обращение закрыто", "/blocks");
});
