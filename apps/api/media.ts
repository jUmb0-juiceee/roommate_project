import { randomUUID } from "node:crypto";
import { z } from "zod";
import { id, route, byId } from "./routes";
import { check, query, one, first, sql, onRollback } from "./db";
import { chat } from "./contact";
import sharp from "sharp";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
interface MediaStorage {
  put(id: string, data: Buffer): Promise<void>;
  get(id: string): Promise<Buffer>;
  remove(id: string): Promise<void>;
}
const storage: MediaStorage = {
  async put(id, data) {
    await mkdir("media", { recursive: true });
    await writeFile("media/" + id, data, { flag: "wx" });
  },
  remove: (id) => rm("media/" + id, { force: true }),
  get: (id) => readFile("media/" + id),
};
route(
  "POST media/upload",
  z.strictObject({
    purpose: z.enum(["photo", "chat", "private"]).default("photo"),
    data: z
      .string()
      .max(7100000)
      .regex(/^data:image\/(jpeg|png|webp);base64,/),
  }),
  async ({ data, purpose }, u) => {
    const id = randomUUID(),
      raw = Buffer.from(data.split(",")[1], "base64");
    check(raw.length <= 5242880, "До 5 МБ", 413);
    const img = sharp(raw, { limitInputPixels: 20000000 });
    const meta = await img.metadata().catch(() => null);
    check(
      meta &&
        data.startsWith("data:image/" + meta.format + ";") &&
        ["jpeg", "png", "webp"].includes(meta.format),
      "Неверное изображение",
      422,
    );
    const buffer = await img
      .rotate()
      .resize({
        width: 1800,
        height: 1800,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp()
      .toBuffer()
      .catch(() => null);
    check(buffer, "Повреждённое изображение", 422);
    onRollback(async () => {
      // A lost commit acknowledgement must never orphan an existing DB reference.
      if (!(await first(sql`select id from asset where id=${id}`)))
        await storage.remove(id);
    });
    await storage.put(id, buffer);
    await query(
      sql`insert into asset(id,uid,purpose) values(${id},${u.id},${purpose})`,
    );
    return { id };
  },
);
route(
  "GET media",
  byId,
  async ({ id }, u, req, res) => {
    const a = await one(
      sql`select purpose,receipt,external_id from asset where id=${id}`,
    );
    if (a.purpose === "private") {
      check(u.id, "Войдите", 401);
      res.setHeader("Cache-Control", "private, no-store");
      await imageTarget(a.receipt ?? a.external_id, !!a.receipt, u.id, false);
    } else if (a.purpose === "chat") {
      check(u.id, "Войдите", 401);
      const m = await one(
        sql`select m.cid from message m join reader r on r.cid=m.cid and r.uid=${u.id} where m.attachment=${id} and m.id>r.floor_id`,
      );

      await chat(u.id, m.cid);
    } else
      await one(
        sql`select id from asset where id=${id} and (uid=${u.id || ""} or exists(select from listing where ${id}=any(photos) and ((state='Опубликовано' and expires>now()) or ${u.role === "admin" || u.role === "moderator"})) or exists(select from account where (avatar=${id} or profile->'gallery' @> jsonb_build_array(${id}::text)) and state='Активна' and status='active' and ${!!u.id} and not exists(select from barriers where src=${u.id || ""} and dst=account.id)))`,
      );
    res.type("image/webp").send(await storage.get(id));
  },
  "public",
);
export async function collectDeleted() {
  const rows = await query(
    sql`select s.id from asset s join account a on s.uid=a.id where s.external_id is null and s.receipt is null and (a.status='deleted' or s.created<now()-interval '24 hours') and not exists(select from account where avatar=s.id or profile->'gallery' @> jsonb_build_array(s.id)) and not exists(select from listing where s.id=any(photos)) and not exists(select from message where attachment=s.id) order by s.id limit 100`,
  );
  for (const r of rows) {
    const removed = await first(
      sql`delete from asset where id=${r.id} and receipt is null and external_id is null and not exists(select from listing where ${r.id}=any(photos)) and not exists(select from account where avatar=${r.id} or profile->'gallery' @> jsonb_build_array(${r.id}::text)) and not exists(select from message where attachment=${r.id}) returning id`,
    );
    if (removed) await storage.remove(id.parse(r.id));
  }
}

async function imageTarget(
  target: string,
  receipt: boolean,
  uid: string,
  write: boolean,
) {
  if (receipt) {
    const r = await one(
      sql`select w.author,w.owner,t.ended from work_item w join tenure t on t.gid=w.gid and t.epoch=w.epoch where w.id=${target} and w.kind='Расходы' and w.state<>'Отменено' and ${uid}=any(t.people) ${write ? sql`for update of w` : sql``}`,
    );
    if (write) {
      const { enabled } = await import("./social");
      await enabled("Расходы");
      check(
        !r.ended && [r.author, r.owner].includes(uid),
        "Только автор или плательщик",
        403,
      );
    }
  } else {
    const r = await one(
      sql`select s.uid,t.leader from saved s left join team t on t.id=s.gid where s.id=${target} and s.url is not null and ((s.gid is null and s.uid=${uid}) or exists(select from member where gid=s.gid and uid=${uid})) ${write ? sql`for update of s` : sql``}`,
    );
    if (write)
      check(r.uid === uid || r.leader === uid, "Только автор или лидер", 403);
  }
}
route(
  "POST media/link",
  z.strictObject({
    id,
    target: id,
    receipt: z.boolean(),
    remove: z.boolean().default(false),
  }),
  async (d, u) => {
    const field = d.receipt ? sql`receipt` : sql`external_id`;
    await imageTarget(d.target, d.receipt, u.id, !d.remove);
    if (d.remove) {
      await one(
        sql`update asset set ${field}=null where id=${d.id} and uid=${u.id} and ${field}=${d.target} returning id`,
      );
    } else {
      await one(
        sql`update asset set ${field}=${d.target} where id=${d.id} and uid=${u.id} and purpose='private' and receipt is null and external_id is null and (select count(*) from asset where ${field}=${d.target})<3 returning id`,
      );
    }
  },
);
