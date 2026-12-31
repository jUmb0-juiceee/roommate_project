import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { route, empty, id, byId, page } from "./routes";
import { membership, roster, verifyInvite, summary } from "./groups";
import { active, allowed } from "./contact";
import { query, check, one, first, sql, notify } from "./db";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
route("GET join/link", empty, async (_, u) => {
  const g = await membership(u.id);
  check(g.leader === u.id);
  return (
    (await first(
      sql`select id,expires,claimed from join_link where gid=${g.id} and expires>now()`,
    )) ?? {}
  );
});
route(
  "POST join/link",
  z.strictObject({ epoch: z.number().int() }),
  async (d, u) => {
    const g = await membership(u.id),
      people = await roster(g.id);
    check(g.leader === u.id && g.epoch === d.epoch && people.length < 3);
    if (people.length === 2)
      check(
        people.every((p) => g.recruiting.includes(p.id)),
        "Оба участника должны разрешить поиск третьего",
      );
    const token = randomBytes(32).toString("hex");
    await query(sql`delete from join_link where gid=${g.id}`);
    await query(
      sql`insert into join_link(gid,epoch,issuer,digest,expires) values(${g.id},${g.epoch}::int,${u.id},${digest(token)},now()+interval '24 hours')`,
    );
    return { token };
  },
);
route("POST join/revoke", byId, async (d, u) => {
  const g = await membership(u.id);
  check(g.leader === u.id);
  return one(
    sql`delete from join_link where gid=${g.id} and id=${d.id} returning id`,
  );
});
route(
  "POST join/claim",
  z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) }),
  async (d, u) => {
    const link = await one(
      sql`select j.* from join_link j join team t on j.gid=t.id and j.epoch=t.epoch and j.issuer=t.leader where j.digest=${digest(d.token)} and not j.claimed and j.expires>now() for update`,
    );
    await verifyInvite(link.gid, link.issuer, u.id, "link");
    await query(sql`update join_link set claimed=true where id=${link.id}`);
    await query(
      sql`insert into invite(gid,uid,ready,expires,via,link_id) values(${link.gid},${u.id},false,${link.expires},'link',${link.id})`,
    );
    await notify(
      (await roster(link.gid)).map((m) => m.id),
      "Заявка на вступление по ссылке",
      "/group",
    );
  },
);
route(
  "POST vacancies",
  z.strictObject({
    kind: z.enum(["Комната", "Место"]),
    budget: z.coerce.number().int().positive().max(10000000),
  }),
  async (d, u) => {
    const g = await membership(u.id);
    const row = await one(
      sql`insert into vacancy(period,leaver,kind,budget,available,approvals) select t.id,m.uid,${d.kind},${d.budget}::int,m.leaves_on,array[m.uid] from tenure t join member m on m.gid=t.gid where t.ended is null and m.uid=${u.id} and m.leaves_on>=current_date and cardinality(t.people)>1 returning id`,
    );
    await notify(
      (await roster(g.id)).map((x) => x.id).filter((x) => x !== u.id),
      "Согласуйте поиск замены",
      "/group",
    );
    return row;
  },
);
route("GET vacancies", z.strictObject({ page }), async (d, u) => {
  const profile = await active(u.id);
  return query(
    sql`select v.id,v.kind,v.budget,v.available::text,a.city,exists(select from applicant where vid=v.id and uid=${u.id}) applied from vacancy v join tenure t on v.period=t.id join account a on a.id=v.leaver where t.ended is null and t.people <@ v.approvals and a.city=${profile.city} and a.status='active' and not exists(select from member where uid=${u.id}) and not exists(select from barriers where src=${u.id} and dst=any(t.people)) order by v.available,v.id limit 20 offset ${20 * d.page}`,
  );
});
route("GET vacancies/team", empty, async (_, u) => {
  const g = await membership(u.id);
  const v = await first(
    sql`select v.id,v.leaver,v.kind,v.budget,v.available::text,v.approvals,t.ended,t.people<@v.approvals published from vacancy v join tenure t on t.id=v.period where t.gid=${g.id} and ${u.id}=any(t.people) and (t.ended is null or (t.epoch=${g.epoch}::int-1 and t.people<@v.approvals and not exists(select from member where uid=v.leaver and gid=t.gid))) order by t.epoch desc limit 1`,
  );
  if (!v) return {};
  return {
    ...v,
    candidates: await query(
      sql`select a.id,a.name,a.budget from applicant x join account a on a.id=x.uid where vid=${v.id} and a.state='Активна' and a.status='active' and not exists(select from member where uid=a.id) and not exists(select from barriers b join member m on b.dst=m.uid where b.src=a.id and m.gid=${g.id}) order by a.id limit 30`,
    ),
  };
});
route(
  "POST vacancies/action",
  z.strictObject({
    id,
    action: z.enum([
      "Согласен",
      "Закрыть",
      "Откликнуться",
      "Отозвать",
      "Пригласить",
    ]),
    candidate: id.optional(),
  }),
  async (d, u) => {
    if (d.action === "Отозвать") {
      await query(
        sql`delete from invite where via='replacement' and uid=${u.id} and gid in(select gid from vacancy v join tenure t on v.period=t.id where v.id=${d.id})`,
      );
      return one(
        sql`delete from applicant where uid=${u.id} and vid=${d.id} returning vid`,
      );
    }
    const v = await one(
      sql`select v.*,t.gid,t.epoch,t.people,t.ended from vacancy v join tenure t on t.id=v.period where v.id=${d.id} for update`,
    );
    if (d.action === "Откликнуться") {
      check(
        !v.ended &&
          v.people.every((x: string) => v.approvals.includes(x)) &&
          !(await first(sql`select from member where uid=${u.id}`)),
      );
      const profile = await active(u.id);
      for (const uid of v.people) await allowed(uid, u.id);
      check(
        !summary([
          ...(await roster(v.gid)).filter((p) => p.id !== v.leaver),
          { profile },
        ]).conflict,
        "Есть несовместимые обязательные условия",
      );
      await query(sql`insert into applicant values(${v.id},${u.id})`);
      await notify(v.people, "Новый кандидат на замену", "/group");
      return;
    }
    const g = await membership(u.id);
    check(v.gid === g.id && v.people.includes(u.id));
    if (d.action === "Закрыть") {
      await query(
        sql`delete from invite where gid=${g.id} and via='replacement'`,
      );
      await query(sql`delete from vacancy where id=${v.id}`);
      return;
    }
    if (d.action === "Согласен") {
      check(!v.ended);
      await query(
        sql`update vacancy set approvals=array_append(array_remove(approvals,${u.id}),${u.id}) where id=${v.id}`,
      );
      return;
    }
    check(
      g.leader === u.id &&
        v.ended &&
        v.epoch + 1 === g.epoch &&
        d.candidate &&
        v.people.every((x: string) => v.approvals.includes(x)),
    );
    await one(
      sql`select from applicant where uid=${d.candidate} and vid=${v.id} and not exists(select from member where gid=${g.id} and uid=${v.leaver})`,
    );
    await verifyInvite(g.id, u.id, d.candidate, "replacement");
    const others = (await roster(g.id)).filter((x) => x.id !== u.id);
    await query(
      sql`insert into invite(gid,uid,ready,expires,via) values(${g.id},${d.candidate},${!others.length},now()+interval '7 days','replacement')`,
    );
    await notify(
      others.length ? others.map((x) => x.id) : [d.candidate],
      "Приглашение на замену",
      "/group",
    );
  },
);
