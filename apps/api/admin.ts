import { route, id, page, empty } from "./routes";
import { z } from "zod";
import { one, query, check, sql, notify } from "./db";
import { chat, allowed, active } from "./contact";
import { leave, stopRequests } from "./groups";
route(
  "POST reports",
  z.strictObject({
    kind: z.enum(["Анкета", "Объявление", "Сообщение"]),
    target: z.union([id, z.number().int().positive()]),
    reason: z.enum([
      "Спам",
      "Мошенничество",
      "Поведение",
      "Недостоверность",
      "Другое",
    ]),
    comment: z.string().max(500).optional(),
  }),
  async (d, u) => {
    let context: string;
    if (d.kind === "Сообщение") {
      check(typeof d.target === "number");
      const m = await one(
        sql`select cid,body,uid from message where id=${d.target}`,
      );
      const reader = await chat(u.id, m.cid);
      check(d.target > reader.floor_id, "Нет доступа", 404);
      check(m.uid !== u.id);
      context = m.uid + " · " + m.body;
    } else {
      check(typeof d.target === "string");
      if (d.kind === "Анкета") {
        await active(u.id);
        await allowed(u.id, d.target);
        const p = await active(d.target);
        context = p.name + " " + (p.bio || "");
      } else
        context = (
          await one(
            sql`select title from listing where id=${d.target} and owner<>${u.id} and state='Опубликовано' and expires>now()`,
          )
        ).title;
    }
    await query(
      sql`insert into report(uid,target,kind,reason,context) values(${u.id},${String(d.target)},${d.kind},${d.reason + " " + (d.comment || "")},${context})`,
    );
    await notify([u.id], "Жалоба принята", "/notifications");
  },
);
const reason = z.string().trim().min(2).max(200);
const paged = z.strictObject({ page, q: z.string().max(80).optional() });
route(
  "GET admin/reports",
  paged,
  async (f) =>
    query(
      sql`select id,kind,target,reason,context,state,created,priority,assigned from report where state=${f.q || "Открыта"} order by priority desc,created,id limit 20 offset ${20 * f.page}`,
    ),
  "staff",
);
route(
  "POST admin/reports",
  z.strictObject({
    id,
    action: z.enum(["В работе", "Решена", "Отклонена"]),
    reason,
  }),
  async (d, u) => {
    const r = await one(
      sql`update report set state=${d.action} where id=${d.id} and state in ('Открыта','В работе') returning uid`,
    );
    await query(
      sql`insert into audit(actor,target,action,reason) values(${u.id},${d.id},${d.action},${d.reason})`,
    );
    if (r.uid) await notify([r.uid], "Жалоба · " + d.action, "/notifications");
  },
  "staff",
);
route(
  "GET admin/audit",
  paged,
  async (f) =>
    query(
      sql`select id,actor,target,action,reason,created from audit order by id desc limit 20 offset ${20 * f.page}`,
    ),
  "admin",
);
route(
  "GET admin/users",
  paged.extend({
    role: z.string().max(20).optional(),
    status: z.string().max(20).optional(),
  }),
  async (f) =>
    query(
      sql`select id,name,status,role,(select count(*)::int from activity where uid=account.id and created>now()-interval '1 hour') recent from account where (name ilike ${"%" + (f.q || "") + "%"} or id=${f.q || ""}) ${f.role ? sql`and role=${f.role}` : sql``} ${f.status ? sql`and status=${f.status}` : sql``} order by id limit 20 offset ${20 * f.page}`,
    ),
  "staff",
);
async function disable(id: string, status: string) {
  await leave(id);
  await query(
    sql`update account set status=${status},state='Скрыта' where id=${id}`,
  );
  await query(sql`delete from session where uid=${id}`);
  await query(sql`delete from interest where src=${id} or dst=${id}`);
  await query(sql`delete from invite where uid=${id}`);
  await query(sql`update chat set closed=true where a=${id} or b=${id}`);
  await query(
    sql`update listing set state='Пауза' where owner=${id} and state in ('На проверке','Опубликовано')`,
  );
  await stopRequests(
    sql`l.owner=${id} or ${id}=any(r.participants)`,
    "Аккаунт недоступен",
  );
}
route("POST deactivate", empty, async (_, u) => {
  check(u.role === "user", "Сначала передайте полномочия");
  await disable(u.id, "inactive");
});
route(
  "POST admin/users",
  z.strictObject({
    id,
    action: z.enum(["suspend", "restore", "user", "moderator", "admin"]),
    reason,
  }),
  async (d, u) => {
    const a = await one(
      sql`select role,status from account where id=${d.id} for update`,
    );
    check(
      d.id !== u.id &&
        !["inactive", "deleted"].includes(a.status) &&
        (u.role === "admin" ||
          (a.role === "user" && ["suspend", "restore"].includes(d.action))),
      "Нет прав",
      403,
    );
    if (d.action === "suspend") await disable(d.id, "suspended");
    else if (d.action === "restore")
      await query(sql`update account set status='active' where id=${d.id}`);
    else await query(sql`update account set role=${d.action} where id=${d.id}`);
    await query(
      sql`insert into audit(actor,target,action,reason) values(${u.id},${d.id},${d.action},${d.reason})`,
    );
  },
  "staff",
);
route(
  "GET admin/overview",
  empty,
  async () =>
    one(
      sql`select count(*)::int "Регистрации",count(*) filter(where state='Активна')::int "Активные анкеты",(select count(*)::int from interest where kind='like') "Интересы",(select count(*)::int from chat where a is not null) "Совпадения",(select count(distinct gid)::int from member) "Группы с участниками",(select count(*)::int from request where submitted) "Отправленные заявки",(select count(*)::int from request where state='Заселились') "Подтвердили заселение",(select count(*)::int from listing where state='Опубликовано' and expires>now()) "Публикации",(select count(*)::int from report) "Жалобы" from account`,
    ),
  "admin",
);
import { verify } from "argon2";
import { randomUUID } from "node:crypto";
route(
  "POST account/delete",
  z.strictObject({
    password: z.string().min(12).max(128),
    confirm: z.literal("УДАЛИТЬ"),
  }),
  async (d, u) => {
    check(u.role === "user", "Сначала передайте полномочия");
    const a = await one(
      sql`select hash from account where id=${u.id} for update`,
    );
    check(await verify(a.hash, d.password), "Неверный пароль", 403);
    await disable(u.id, "deleted");
    await query(sql`delete from product_actor where uid=${u.id}`);
    await query(sql`delete from milestone where uid=${u.id}`);
    for (const stmt of [
      sql`delete from departure_check where uid=${u.id}`,
      sql`delete from applicant where uid=${u.id}`,
      sql`delete from join_link where issuer=${u.id}`,
      sql`delete from comparison where uid=${u.id}`,
      sql`delete from spending_limit where scope=${u.id}`,
      sql`delete from import_log where uid=${u.id}`,
      sql`delete from saved_label where uid=${u.id}`,
      sql`delete from request_note where uid=${u.id}`,
      sql`delete from listing_view where uid=${u.id}`,
    ])
      await query(stmt);
    await query(sql`delete from candidate where uid=${u.id} or target=${u.id}`);
    await query(sql`delete from introduction where uid=${u.id}`);
    await query(sql`delete from discussion where uid=${u.id}`);
    await query(sql`delete from decision where snapshot->>'uid'=${u.id}`);
    await query(
      sql`update account set name='Удалённый участник',email=${randomUUID() + "@deleted.invalid"},hash='',city=null,budget=null,startdate=null,enddate=null,districts='{}',profile='{}',avatar=null,muted='{}' where id=${u.id}`,
    );
    await query(
      sql`update listing set state='Архив',title='Снято',photos='{}',details='{}',reason=null where owner=${u.id}`,
    );
    await query(
      sql`update message set removed=true,body='Сообщение удалено',attachment=null where uid=${u.id}`,
    );
    await query(
      sql`update request set details=jsonb_build_object('intro','Удалённый участник','monthly',details->'monthly') where uid=${u.id}`,
    );
    await query(
      sql`update event set body='Действие удалённого участника' where actor=${u.id}`,
    );
    await query(
      sql`delete from saved where uid=${u.id} and (gid is null or url is not null)`,
    );
    await query(sql`delete from search where uid=${u.id}`);
    await query(sql`delete from reaction where uid=${u.id}`);
    await query(
      sql`update reader set draft='',bookmark=null where uid=${u.id}`,
    );
    await query(sql`delete from feedback where uid=${u.id}`);
    await query(sql`delete from notice where uid=${u.id}`);
    await query(sql`delete from blocked where src=${u.id} or dst=${u.id}`);
    await query(sql`update activity set uid=null where uid=${u.id}`);
    await query(
      sql`update report set context='Удалено' where target=${u.id} or target in(select id::text from message where uid=${u.id}) or target in(select id from listing where owner=${u.id})`,
    );
    await query(
      sql`update report set uid=null,reason='Заявитель удалён' where uid=${u.id}`,
    );
  },
);

route(
  "POST admin/assign",
  z.strictObject({ id, priority: z.coerce.number().int().min(1).max(3) }),
  async (d, u) => {
    await one(
      sql`update report set priority=${d.priority}::int,assigned=${u.id},state='В работе' where id=${d.id} and assigned is null and state in ('Открыта','В работе') returning id`,
    );
    await query(
      sql`insert into audit(actor,target,action,reason) values(${u.id},${d.id},'Назначение жалобы',${"Приоритет " + d.priority})`,
    );
  },
  "staff",
);

route("GET reports", z.strictObject({ page }), async (d, u) =>
  query(
    sql`select id,reason,kind,created,state from report where uid=${u.id} order by created desc,id limit 20 offset ${20 * d.page}`,
  ),
);
