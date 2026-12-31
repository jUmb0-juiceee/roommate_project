import { z } from "zod";
import { route, byId, id, empty } from "./routes";
import { query, check, first, sql, one, notify } from "./db";
import { chat } from "./contact";
export async function enabled(name: string) {
  await one(sql`select name from module where name=${name} and enabled`);
}
route("GET modules", empty, async () =>
  query(sql`select * from module order by name`),
);
route(
  "POST admin/modules",
  z.strictObject({ name: z.string().max(40), enabled: z.boolean() }),
  async (d, u) => {
    const r = await one(
      sql`update module set enabled=${d.enabled} where name=${d.name} returning name`,
    );
    await query(
      sql`insert into audit(actor,target,action,reason) values(${u.id},${d.name},'Модуль',${d.enabled ? "Включён" : "Отключён"})`,
    );
    return r;
  },
  "admin",
);
async function pair(cid: string, uid: string) {
  await enabled("Знакомство");
  const c = await chat(uid, cid);
  check(
    c.a && c.b && !c.closed && [c.a, c.b].includes(uid),
    "Нет активного знакомства",
    403,
  );
  return c.a === uid ? c.b : c.a;
}
route("GET intro", byId, async (d, u) => {
  const other = await pair(d.id, u.id);
  const mine = await first(
    sql`select answers from introduction where uid=${u.id} and cid=${d.id}`,
  );
  const peer = mine
    ? await first(
        sql`select answers from introduction where uid=${other} and cid=${d.id}`,
      )
    : null;
  const meeting = await first(sql`select * from meeting where cid=${d.id}`);
  return { mine: mine?.answers, peer: peer?.answers, meeting };
});
route(
  "POST intro",
  z.strictObject({
    id,
    answers: z
      .array(z.enum(["Да", "Нет", "Обсудим"]))
      .length(4)
      .nullable(),
  }),
  async (d, u) => {
    await pair(d.id, u.id);
    if (!d.answers) {
      await query(
        sql`delete from introduction where cid=${d.id} and uid=${u.id}`,
      );
      return;
    }
    await query(
      sql`insert into introduction values(${d.id},${u.id},${JSON.stringify(d.answers)}::jsonb) on conflict(cid,uid) do update set answers=excluded.answers`,
    );
  },
);
route(
  "POST meeting",
  z.strictObject({
    id,
    version: z.number().int().min(0),
    state: z.enum(["Предложено", "Подтверждено", "Отклонено", "Отменено"]),
    kind: z.enum(["В чате", "Лично"]).optional(),
    slot: z.iso.datetime().optional(),
  }),
  async (d, u) => {
    const other = await pair(d.id, u.id);
    const old = await first(
      sql`select * from meeting where cid=${d.id} for update`,
    );
    check((old?.version ?? 0) === d.version, "Обновите предложение");
    if (d.state === "Предложено") {
      check(
        d.kind && d.slot && Date.parse(d.slot) > Date.now(),
        "Выберите будущее время",
      );
      await query(
        sql`insert into meeting(cid,proposer,slot,kind,state) values(${d.id},${u.id},${d.slot}::timestamptz,${d.kind},${d.state}) on conflict(cid) do update set proposer=excluded.proposer,slot=excluded.slot,kind=excluded.kind,state=excluded.state,version=meeting.version+1,reminded=false`,
      );
    } else {
      check(
        old &&
          old.slot > new Date() &&
          (d.state === "Отменено"
            ? ["Предложено", "Подтверждено"].includes(old.state)
            : old.proposer !== u.id && old.state === "Предложено"),
        "Нет доступного предложения",
      );
      await query(
        sql`update meeting set version=version+1,state=${d.state} where cid=${d.id}`,
      );
    }
    await notify([other], "Знакомство · " + d.state, "/messages?id=" + d.id);
  },
);
route("GET meeting/calendar", byId, async (d, u, req, res) => {
  await pair(d.id, u.id);
  const m = await one(
    sql`select * from meeting where cid=${d.id} and state='Подтверждено'`,
  );
  const utc = (date: Date) =>
    date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  res
    .attachment("meeting.ics")
    .type("text/calendar")
    .send(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//ROOMMATE//Meeting//RU",
        "BEGIN:VEVENT",
        "UID:" + d.id + "@roommate.local",
        "SEQUENCE:" + m.version,
        "DTSTAMP:" + utc(new Date()),
        "DTSTART:" + utc(m.slot),
        "SUMMARY:Знакомство ROOMMATE",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
    );
});
