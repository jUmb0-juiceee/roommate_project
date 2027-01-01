import { track } from "./analytics";
import { stopRequests } from "./groups";
import { route, empty, demo } from "./routes";
import { check, query, one, first, sql, afterCommit } from "./db";
import { profile, complete, text } from "../../packages/contracts";
import { z } from "zod";
import { hash, verify } from "argon2";
import { randomBytes, createHash } from "node:crypto";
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
        track(uid, "user_registered");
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
      afterCommit(async () => {
        res.cookie("rm", raw, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.APP_ENV === "production",
          maxAge: 1209600000,
          path: "/",
        });
      });
      return { id: uid };
    },
    "public",
  );
route("POST auth/logout", empty, async (_, u, req, res) => {
  await query(sql`delete from session where token=${u.token}`);
  afterCommit(async () => {
    res.clearCookie("rm");
  });
});
const me = (u: { id?: string }) =>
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
    const old = await one(
      sql`select profile,state from account where id=${u.id}`,
    );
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
    if (state !== "Черновик" && old.state === "Черновик")
      track(u.id, "profile_completed");
    if (state === "Активна")
      await (await import("./people")).alertCandidates(u.id, data);
  },
);
