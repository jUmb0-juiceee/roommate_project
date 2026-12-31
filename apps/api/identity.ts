import { stopRequests } from "./groups";
import { route, empty, demo, byId, id } from "./routes";
import { check, query, one, first, sql } from "./db";
import { profile, complete, text } from "../../packages/contracts";
import { z } from "zod";
import { hash, verify } from "argon2";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
const credentials = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(12).max(128),
});
const signup = credentials.extend({
  name: text,
  adult: z.literal("on"),
  terms: z.literal("on"),
});
for (const method of ["login", "register"])
  route(
    "POST auth/" + method,
    method === "login"
      ? credentials
      : signup.transform(async ({ password, ...fields }) => ({
          ...fields,
          passwordHash: await hash(password),
        })),
    async (d, _, req, res) => {
      let uid: string;
      if ("name" in d) {
        const password = d.passwordHash;
        uid = (
          await one(
            sql`insert into account(email,name,hash) values(${d.email},${d.name},${password}) returning id`,
          )
        ).id;
      } else {
        const u = await first(
          sql`select id,hash,status from account where email=${d.email}`,
        );
        const valid = u?.hash
          ? await verify(u.hash, d.password)
          : (await hash(d.password)) && false;
        check(
          valid && u.status === "active",
          "Неверные данные или аккаунт недоступен",
          401,
        );
        uid = u.id;
      }
      const raw = randomBytes(32).toString("hex"),
        token = createHash("sha256").update(raw).digest("hex");
      await query(
        sql`insert into session values(${token},${uid},now()+interval '14 days')`,
      );
      await query(sql`update account set seen=now() where id=${uid}`);
      res.cookie("rm", raw, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.APP_ENV === "production",
        maxAge: 1209600000,
        path: "/",
      });
      return { id: uid };
    },
    "public",
  );
route("POST auth/logout", empty, async (_, u, req, res) => {
  await query(sql`delete from session where token=${u.token}`);
  res.clearCookie("rm");
});
const me = (u: Record<string, any>) =>
  one(
    sql`select id,name,state,role,(select count(*)::int from notice where uid=a.id and not seen) unread,(select count(*)::int from reader r join message m on m.cid=r.cid and m.id>greatest(r.pos,r.floor_id) and m.uid<>r.uid where r.uid=a.id and not m.removed and not archived and not exists(select from reader other join barriers b on b.dst=other.uid and b.src=a.id where other.cid=r.cid)) messages from account a where id=${u.id}`,
  );
route("GET auth/me", empty, async (_, u) => me(u));
route(
  "GET session",
  empty,
  async (_, u) => (u.id ? me(u) : { guest: true }),
  "public",
);
route(
  "GET reference",
  empty,
  async () => ({
    cities: await query(sql`select * from city order by id limit 100`),
    demo,
    ...(demo && {
      accounts: [
        "anna",
        "max",
        "ira",
        "owner",
        "moderator",
        "admin",
        "team",
        "team2",
        "intro",
        "intro2",
        "pair",
        "pair2",
        "home",
        "home2",
        "flat",
        "flat2",
        "flat3",
        "former",
      ],
      password: "Roommate!2026",
    }),
  }),
  "public",
);
route("GET profile", empty, async (_, u) => {
  const a = await one(
    sql`select profile,name,state,resume_on::text from account where id=${u.id}`,
  );
  return {
    ...a.profile,
    name: a.name,
    state: a.state,
    resumeOn: a.resume_on ?? undefined,
  };
});
export async function assets(ids: string[], uid: string) {
  for (const id of ids)
    await one(
      sql`select id from asset where id=${id} and uid=${uid} and purpose='photo' for update`,
    );
}
export async function area(city: string, districts: string[]) {
  await one(
    sql`select id from city where id=${city} and districts @> ${districts}::text[]`,
  );
}
route(
  "POST profile",
  z.strictObject({
    state: z.enum(["Черновик", "Заполнена", "Активна", "Пауза", "Скрыта"]),
    resumeOn: z.iso.date().optional(),
    data: profile.partial(),
  }),
  async ({ state, data, resumeOn }, u) => {
    if (state !== "Черновик") complete.parse(data);
    const old = await one(sql`select profile from account where id=${u.id}`);
    const keys = [
      "city",
      "districts",
      "budget",
      "min",
      "max",
      "startdate",
      "enddate",
      "size",
      "basis",
      "entry",
      "districtRule",
      "sleep",
      "sleepRule",
      "noise",
      "noiseRule",
      "clean",
      "cleanRule",
      "guests",
      "guestsRule",
      "pet",
      "pets",
      "smoke",
      "smoking",
      "goal",
    ];
    if (
      keys.some(
        (k) =>
          JSON.stringify(old.profile[k]) !==
          JSON.stringify((data as Record<string, unknown>)[k]),
      )
    ) {
      await query(
        sql`update team set limits=null,agreed='{}',recruiting='{}',revision=revision+1 where id in(select gid from member where uid=${u.id})`,
      );
      await query(
        sql`update allocation set approvals='{}',version=version+1 where sid in(select s.id from saved s join member m on s.gid=m.gid where m.uid=${u.id})`,
      );
      await stopRequests(
        sql`r.gid is not null and ${u.id}=any(r.participants) and r.state in ('Согласование','Отправлена','Обсуждение','Предложено время')`,
        "Условия участника изменились. Нужно повторное согласование",
      );
    }
    if (data.city) await area(data.city, data.districts || []);
    if (resumeOn)
      check(
        state === "Пауза" && resumeOn > new Date().toISOString().slice(0, 10),
        "Укажите будущую дату",
      );
    if (state !== "Активна")
      await query(
        sql`delete from invite where uid=${u.id} or gid in(select gid from member where uid=${u.id})`,
      );
    if (data.gallery) await assets(data.gallery, u.id);
    if (data.avatar) await assets([String(data.avatar)], u.id);
    await query(
      sql`update account set resume_on=${resumeOn ?? null}::date,name=${data.name || u.name},profile=${JSON.stringify(data)}::jsonb,city=${data.city ?? null},state=${state},districts=${data.districts || []}::text[],budget=${data.budget ?? null}::int,startdate=${data.startdate ?? null}::date,enddate=${data.enddate ?? null}::date,avatar=${data.avatar || null},seen=now() where id=${u.id}`,
    );
    if (state === "Активна")
      await (await import("./people")).alertCandidates(u.id, data);
  },
);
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
      const { chat } = await import("./contact");
      await chat(u.id, m.cid);
    } else
      await one(
        sql`select id from asset where id=${id} and (uid=${u.id || ""} or exists(select from listing where ${id}=any(photos) and ((state='Опубликовано' and expires>now()) or ${["admin", "moderator"].includes(u.role)})) or exists(select from account where (avatar=${id} or profile->'gallery' @> jsonb_build_array(${id}::text)) and state='Активна' and status='active' and ${!!u.id} and not exists(select from barriers where src=${u.id || ""} and dst=account.id)))`,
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
