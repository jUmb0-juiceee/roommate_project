import { track } from "./analytics";
import { z } from "zod";
import { route, byId, id, page } from "./routes";
import { query, one, first, check, sql, atomic } from "./db";
import { chat, chats, closePair } from "./contact";
route("POST matches/end", byId, async ({ id }, u) => {
  const c = await chat(u.id, id);
  check(c.a && !c.closed);
  await closePair(c.a, c.b);
});
route(
  "GET conversations",
  z.strictObject({
    page,
    archive: z.literal("1").optional(),
    q: z.string().trim().max(80).optional(),
  }),
  async (f, u) =>
    query(
      sql`select t.*,m.body,(select count(*)::int from message where cid=t.id and id>t.floor_id and not removed and id>pos and uid<>${u.id}) unread from (${chats(u.id)}) t left join lateral(select body,created from message where cid=t.id and id>t.floor_id order by id desc limit 1)m on true where t.archived=${!!f.archive} ${f.q ? sql`and exists(select from message where cid=t.id and id>t.floor_id and not removed and body ilike ${"%" + f.q + "%"})` : sql``} order by t.pinned desc,m.created desc nulls last,t.id limit 20 offset ${f.page * 20}`,
    ),
);
const cursor = z.coerce.number().int().nonnegative();
route(
  "GET messages",
  z.strictObject({
    id,
    after: cursor.optional(),
    before: cursor.optional(),
    since: cursor.optional(),
    lowest: cursor.optional(),
  }),
  async (f, u) =>
    atomic(async () => {
      const c = await chat(u.id, f.id);
      const delta = f.since !== undefined;
      c.readers = (
        await query(
          sql`select pos from reader where cid=${f.id} and uid<>${u.id}`,
        )
      ).map((x) => x.pos);
      c.mark = await first(
        sql`select m.id,m.body from reader r join message m on m.id=r.bookmark and m.cid=r.cid and m.id>r.floor_id where r.cid=${f.id} and r.uid=${u.id} and not removed`,
      );
      const rows = await query(
        sql`with batch as materialized (select m.* from message m where m.cid=${f.id} and m.id>${c.floor_id}::int and ${delta ? sql`m.sync_rev>${f.since}::int and m.id>=${f.lowest ?? 0}::int order by m.sync_rev` : sql`m.id>${f.after ?? 0}::int and m.id<${f.before ?? 2147483647}::int order by m.id ${f.after ? sql`asc` : sql`desc`}`} limit 40) select m.sync_rev,m.id,m.body,m.attachment,m.uid,a.name,m.created,m.edited,m.removed,case when not m.removed then (select jsonb_agg(jsonb_build_object('icon',icon,'mine',uid=${u.id})) from reaction where mid=m.id) end reactions,(select left(parent.body,160) from message parent where parent.id=m.reply and parent.cid=m.cid and parent.id>${c.floor_id}) quote from batch m join account a on m.uid=a.id order by ${delta ? sql`m.sync_rev` : f.after ? sql`m.id` : sql`m.id desc`}`,
      );
      return {
        chat: c,
        rows: delta || f.after ? rows : rows.reverse(),
        revision: delta && rows.length === 40 ? rows[39].sync_rev : c.sync_rev,
      };
    }),
);
route(
  "POST messages/send",
  z.strictObject({
    id,
    body: z.string().trim().min(1).max(3000),
    attachment: id.optional(),
    nonce: id.optional(),
    reply: z.number().int().positive().optional(),
  }),
  async ({ id, body, attachment, nonce, reply }, u) => {
    const c = await chat(u.id, id);
    check(!c.closed);
    await query(
      sql`update reader set draft='' where cid=${id} and uid=${u.id} and draft=${body}`,
    );
    if (reply)
      await one(
        sql`select id from message where cid=${id} and id=${reply} and id>${c.floor_id} and not removed`,
      );
    if (
      nonce &&
      (await first(
        sql`select from message where cid=${id} and uid=${u.id} and nonce=${nonce}`,
      ))
    )
      return;
    if (attachment)
      await one(
        sql`select id from asset where id=${attachment} and uid=${u.id} and purpose='chat'`,
      );
    const inserted = await first(
      sql`insert into message(cid,uid,body,attachment,nonce,reply) values(${id},${u.id},${body},${attachment || null},${nonce ?? null},${reply ?? null}::int) on conflict(cid,uid,nonce) do nothing returning id`,
    );
    if (!inserted) return;
    track(u.id, "message_sent");
    const path = "/messages?id=" + id;
    await query(
      sql`insert into notice(uid,body,path) select uid,'Новое сообщение',${path} from reader r where not r.muted and not r.archived and not exists(select from account where account.id=r.uid and 'Сообщения'=any(muted)) and cid=${id} and uid<>${u.id} and not exists(select from notice n where n.uid=r.uid and not seen and n.path=${path} and body='Новое сообщение')`,
    );
  },
);
route(
  "POST messages/read",
  z.strictObject({ id, pos: cursor }),
  async ({ id, pos }, u) => {
    await chat(u.id, id);
    await query(
      sql`update reader set pos=greatest(pos,${pos}::int) where cid=${id} and uid=${u.id} and exists(select from message where cid=${id} and id>reader.floor_id and id=${pos})`,
    );
  },
);
route(
  "POST messages/change",
  z.strictObject({
    id,
    mid: z.number().int().positive(),
    body: z.string().trim().min(1).max(3000).nullable(),
  }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    check(!c.closed || d.body === null);
    return one(
      sql`update message set body=${d.body ?? "Сообщение удалено"},edited=now(),removed=${d.body === null},attachment=case when ${d.body === null} then null else attachment end where cid=${d.id} and id>${c.floor_id} and id=${d.mid} and uid=${u.id} and not removed returning id`,
    );
  },
);
route(
  "POST conversations/options",
  z.strictObject({
    id,
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    muted: z.boolean().optional(),
  }),
  async (d, u) => {
    await chat(u.id, d.id);
    return one(
      sql`update reader set pinned=coalesce(${d.pinned ?? null}::boolean,pinned),archived=coalesce(${d.archived ?? null}::boolean,archived),muted=coalesce(${d.muted ?? null}::boolean,muted) where uid=${u.id} and cid=${d.id} returning cid`,
    );
  },
);
route(
  "GET messages/find",
  z.strictObject({ id, page, q: z.string().trim().min(1).max(80) }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    return query(
      sql`select id,body,created from message where cid=${d.id} and id>${c.floor_id} and not removed and body ilike ${"%" + d.q + "%"} order by id desc limit 20 offset ${20 * d.page}`,
    );
  },
);
route(
  "POST messages/mark",
  z.strictObject({
    id,
    mid: cursor,
    icon: z.enum(["👍", "❤️", "✅", ""]).optional(),
    clear: z.boolean().optional(),
  }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    check(!c.closed);
    await one(
      sql`select id from message where cid=${d.id} and id=${d.mid} and id>${c.floor_id} and not removed`,
    );
    if (d.icon === undefined)
      await query(
        sql`update reader set bookmark=${d.clear ? null : d.mid}::int where cid=${d.id} and uid=${u.id}`,
      );
    else if (d.icon)
      await query(
        sql`insert into reaction values(${d.mid}::int,${u.id},${d.icon}) on conflict(mid,uid) do update set icon=excluded.icon`,
      );
    else
      await query(sql`delete from reaction where mid=${d.mid} and uid=${u.id}`);
  },
);
route("GET draft", byId, async (d, u) => {
  const c = await chat(u.id, d.id);
  check(!c.closed);
  return one(sql`select draft from reader where cid=${d.id} and uid=${u.id}`);
});
route(
  "POST draft",
  z.strictObject({ id, body: z.string().max(3000) }),
  async (d, u) => {
    const c = await chat(u.id, d.id);
    check(!c.closed);
    await query(
      sql`update reader set draft=${d.body} where cid=${d.id} and uid=${u.id}`,
    );
  },
);
