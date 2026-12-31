import { query, one, first, sql, check, notify, Row } from "./db";
import { match } from "./matching";
import { route, byId, id, empty } from "./routes";
import { z } from "zod";
import { active, allowed, readers } from "./contact";
export async function stopRequests(
  condition: ReturnType<typeof sql>,
  reason: string,
) {
  const rows = await query(
    sql`update request r set done=true,state='Остановлена',approvals='{}',version=version+1 from listing l where l.id=r.lid and not done and (${condition}) returning r.id,r.cid,r.participants,l.owner,r.submitted`,
  );
  for (const r of rows) {
    await query(sql`insert into event(rid,body) values(${r.id},${reason})`);
    if (r.cid) await query(sql`update chat set closed=true where id=${r.cid}`);
    await notify(
      [...r.participants, ...(r.submitted ? [r.owner] : [])],
      reason,
      "/applications",
    );
  }
}
export async function roster(gid: string) {
  return query(
    sql`select a.id,a.name,a.profile || jsonb_build_object('groupLimits',case when t.limits is not null and not exists(select from member x where x.gid=t.id and not(x.uid=any(t.agreed))) then t.limits end) profile,m.leaves_on::text,m.joined from member m join team t on t.id=m.gid join account a on m.uid=a.id where m.gid=${gid} order by joined,a.id`,
  );
}
export async function membership(uid: string) {
  return one(
    sql`select t.* from team t join member on gid=t.id where uid=${uid}`,
  );
}
export function summary(rows: Row[]) {
  const ps = rows.map((x) => x.profile);
  const narrow = ps.map((p) => p.districts || []).filter((ds) => ds.length);
  const districts = narrow.length
    ? narrow.reduce((a: string[], b: string[]) =>
        a.filter((d) => b.includes(d)),
      )
    : [];
  const sizes = ["2", "3"].filter((n) => ps.every((p) => p.size?.includes(n)));
  const strict = ps.filter(
    (p) => p.districtRule === "Строго" && p.districts?.length,
  );
  const strictConflict =
    strict.length > 0 &&
    !strict[0].districts.some((d: string) =>
      strict.every((p) => p.districts.includes(d)),
    );
  const conflict =
    strictConflict ||
    ps.some((p, i) => !p.budget || ps.slice(i + 1).some((q) => !match(p, q))) ||
    !sizes.some((n) => Number(n) >= rows.length) ||
    (!!narrow.length &&
      !districts.length &&
      ps.every((p) => p.districtRule === "Строго"));
  return {
    conflict,
    sizes,
    districts,
    city: ps[0]?.city,
    budget: ps.reduce((s, p) => s + (p.budget || 0), 0),
    uncertain: ps.some((p) => p.basis !== "Все расходы"),
    start: ps
      .map((p) => p.startdate)
      .sort()
      .at(-1),
    end: ps.map((p) => p.enddate).sort()[0],
    min: Math.max(...ps.map((p) => p.min)),
    max: Math.min(...ps.map((p) => p.max)),
    members: rows.map(({ id, name }) => ({ id, name })),
  };
}
async function changed(gid: string) {
  await query(
    sql`delete from allocation where sid in(select id from saved where gid=${gid})`,
  );
  await query(
    sql`update agreement set body='',version=version+1,approvals='{}' where gid=${gid}`,
  );
  await query(
    sql`update team set epoch=epoch+1,limits=null,agreed='{}',recruiting='{}',revision=revision+1 where id=${gid}`,
  );
  await stopRequests(
    sql`r.gid=${gid}`,
    "Состав группы изменился. Нужна новая заявка",
  );
  const rows = await roster(gid);
  await notify(
    rows.map((x) => x.id),
    "Состав группы изменился",
    "/group",
  );
  await query(
    sql`delete from vote where sid in(select id from saved where gid=${gid})`,
  );
  if (rows.length === 3 || !rows.length)
    await query(sql`delete from invite where gid=${gid}`);
}
export async function leave(uid: string) {
  const m = await first(sql`delete from member where uid=${uid} returning gid`);
  if (!m) return;
  const g = m.gid;
  await query(
    sql`delete from reader where uid=${uid} and (cid=${g} or cid in(select cid from request where gid=${g}))`,
  );
  await query(
    sql`delete from vote where uid=${uid} and sid in(select id from saved where gid=${g})`,
  );
  const rows = await roster(g);
  if (!rows.length) await query(sql`update chat set closed=true where id=${g}`);
  if (await first(sql`select from team where id=${g} and leader=${uid}`)) {
    await query(
      sql`update team set leader=${rows[0]?.id || null} where id=${g}`,
    );
    await query(sql`delete from invite where gid=${g}`);
  }
  await changed(g);
}
export async function stopForBlock(a: string, b: string) {
  const shared = await first(
    sql`select gid from member where uid=${a} and gid in(select gid from member where uid=${b})`,
  );
  if (shared) await leave(a);
  await query(
    sql`delete from invite where (uid=${a} and gid in(select gid from member where uid=${b})) or (uid=${b} and gid in(select gid from member where uid=${a}))`,
  );
  await stopRequests(
    sql`(l.owner=${a} and ${b}=any(r.participants)) or (l.owner=${b} and ${a}=any(r.participants))`,
    "Контакт недоступен",
  );
}
async function create(uid: string) {
  await active(uid);
  const { id } = await one(
    sql`insert into chat(kind) values('Группа') returning id`,
  );
  await query(sql`insert into team(id,leader) values(${id},${uid})`);
  await query(sql`insert into member(uid,gid) values(${uid},${id})`);
  await readers(id, [uid]);
  await query(sql`delete from invite where uid=${uid}`);
  return { id, leader: uid };
}
route("POST groups", empty, async (_, u) => create(u.id));
route("GET groups", empty, async (_, u) => {
  const t = await first(
    sql`select t.id,t.living,t.epoch,t.leader,t.revision,t.limits,t.agreed,t.recruiting from team t join member on gid=t.id where uid=${u.id}`,
  );
  if (!t)
    return {
      invites: await Promise.all(
        (
          await query(
            sql`select gid,expires from invite where ready and uid=${u.id} and expires>now() order by expires desc limit 20`,
          )
        ).map(async (i) => ({ ...i, ...summary(await roster(i.gid)) })),
      ),
    };
  const people = await roster(t.id);
  const pending = await query(
    sql`select i.uid id,a.name,i.expires,i.ready,i.via,i.approved,a.profile from invite i join account a on i.uid=a.id where i.gid=${t.id} and i.expires>now() and a.status='active' and a.state='Активна' and not exists(select from barriers where src=i.uid and dst=any(${people.map((m) => m.id)}::text[])) order by i.expires desc limit 20`,
  );
  return {
    ...t,
    ...summary(people),
    members: people.map(({ id, name, leaves_on }) => ({ id, name, leaves_on })),
    pending: pending.map(({ profile, ...i }) => ({
      ...i,
      scores: people.map((m) => ({
        name: m.name,
        score: match(m.profile, profile)?.score,
      })),
    })),
  };
});
export async function verifyInvite(
  gid: string,
  leader: string,
  uid: string,
  via = "chat",
) {
  if (via === "chat")
    await one(
      sql`select id from chat where a=least(${leader},${uid}) and b=greatest(${leader},${uid}) and not closed`,
    );
  const rows = await roster(gid);
  check(
    rows.length < 3 && !(await first(sql`select from member where uid=${uid}`)),
    "Нет свободного места или участник уже в группе",
  );
  if (rows.length === 2) {
    const team = await one(
      sql`select leader,recruiting from team where id=${gid} for update`,
    );
    check(
      team.leader === leader &&
        rows.every((m) => team.recruiting.includes(m.id)),
      "Оба участника должны разрешить поиск третьего",
    );
  }
  for (const m of rows) {
    await allowed(uid, m.id);
    await active(m.id);
  }
  const profile = await active(uid);
  check(
    !summary([...rows, { id: uid, profile }]).conflict &&
      (rows.length < 2 || fitsThird(rows, profile)),
    "Есть несовместимые обязательные условия",
  );
}
route("POST groups/invite", byId, async ({ id }, u) => {
  const t =
    (await first(
      sql`select t.* from team t join member on gid=t.id where uid=${u.id}`,
    )) || (await create(u.id));
  check(t.leader === u.id);
  await verifyInvite(t.id, u.id, id);
  const others = (await roster(t.id))
    .map((m) => m.id)
    .filter((x) => x !== u.id);
  const invitation = await first(
    sql`insert into invite(gid,uid,expires,ready) values(${t.id},${id},now()+interval '7 days',${!others.length}) on conflict(gid,uid) do update set expires=excluded.expires,ready=excluded.ready,via='chat',approved='{}',link_id=null where invite.expires<=now() returning gid`,
  );
  if (invitation)
    await notify(
      others.length ? others : [id],
      others.length ? "Нужно решение по кандидату" : "Приглашение в группу",
      "/group",
    );
});
route(
  "POST groups/respond",
  z.strictObject({ id, accept: z.boolean() }),
  async (d, u) => {
    const { leader, via } = await one(
      sql`select t.leader,i.via from team t join invite i on t.id=i.gid where t.id=${d.id} and i.uid=${u.id} and i.ready and i.expires>now() for update`,
    );
    await query(sql`delete from invite where gid=${d.id} and uid=${u.id}`);
    if (!d.accept) return;
    await verifyInvite(d.id, leader, u.id, via);
    await query(sql`insert into member(uid,gid) values(${u.id},${d.id})`);
    await query(sql`delete from invite where uid=${u.id}`);
    await readers(d.id, [u.id]);
    await changed(d.id);
  },
);
route("POST groups/leave", empty, async (_, u) => leave(u.id));
route("POST groups/archive", empty, async (_, u) => {
  const g = await membership(u.id);
  check(g.leader === u.id);
  for (const m of await roster(g.id)) await leave(m.id);
});
route("POST groups/transfer", byId, async ({ id }, u) => {
  const g = await membership(u.id);
  check(g.leader === u.id && (await membership(id)).id === g.id);
  await query(
    sql`update team set recruiting='{}',leader=${id} where id=${g.id}`,
  );
  await query(sql`delete from invite where gid=${g.id}`);
  await notify(
    (await roster(g.id)).map((m) => m.id),
    "Лидер изменился",
    "/group",
  );
});

route(
  "POST groups/recruit",
  z.strictObject({ open: z.boolean() }),
  async (d, u) => {
    const t = await membership(u.id),
      people = await roster(t.id);
    check(
      people.length === 2 && (!d.open || summary(people).sizes.includes("3")),
      "Участники должны разрешить проживание втроём",
    );
    await query(
      sql`update team set recruiting=case when ${d.open} then array_append(array_remove(recruiting,${u.id}),${u.id}) else array_remove(recruiting,${u.id}) end where id=${t.id}`,
    );
  },
);
route(
  "POST groups/limits",
  z.strictObject({
    revision: z.number().int(),
    max: z.coerce.number().int().positive(),
    district: z.string().max(80),
  }),
  async (d, u) => {
    const t = await membership(u.id),
      s = summary(await roster(t.id));
    check(
      t.revision === d.revision &&
        d.max <= s.budget &&
        (!s.districts.length ||
          !d.district ||
          s.districts.includes(d.district)),
      "Проверьте ограничения группы",
    );
    if (d.district)
      await one(
        sql`select id from city where id=${s.city} and ${d.district}=any(districts)`,
      );
    await query(
      sql`update team set limits=${JSON.stringify({ max: d.max, district: d.district })}::jsonb,agreed=array[${u.id}]::text[],revision=revision+1 where id=${t.id}`,
    );
  },
);
route(
  "POST groups/agree",
  z.strictObject({ revision: z.number().int(), approve: z.boolean() }),
  async (d, u) => {
    const t = await membership(u.id);
    check(t.revision === d.revision && t.limits);
    const ids = new Set<string>(t.agreed);
    if (d.approve) ids.add(u.id);
    else ids.delete(u.id);
    await query(
      sql`update team set agreed=${[...ids]}::text[] where id=${t.id}`,
    );
  },
);
export async function recruiting(uid: string) {
  const t = await first(
    sql`select t.id,t.leader,cardinality(t.recruiting) n from team t join member on gid=t.id where uid=${uid}`,
  );
  if (!t) return null;
  const members = await roster(t.id);
  if (members.length === 1) return null;
  check(
    t.leader === uid && members.length === 2 && t.n === 2,
    "Для поиска третьего соседа нужны согласие группы и роль лидера",
  );
  return members;
}
export function fitsThird(members: Row[], p: Row) {
  return (
    !summary([...members, { profile: p }]).conflict &&
    members.every(
      (m) => m.profile.size?.includes("3") && match(m.profile, p),
    ) &&
    p.size?.includes("3")
  );
}

route(
  "POST groups/review",
  z.strictObject({ id, approve: z.boolean() }),
  async (d, u) => {
    const g = await membership(u.id);
    if (!d.approve) {
      await one(
        sql`delete from invite where gid=${g.id} and uid=${d.id} returning gid`,
      );
      return;
    }
    const i = await one(
      sql`select via,approved from invite where gid=${g.id} and uid=${d.id} and not ready and expires>now() for update`,
    );
    check(
      i.via === "link" || g.leader !== u.id,
      "Нужно решение второго участника",
    );
    await verifyInvite(g.id, g.leader, d.id, i.via);
    const approved = Array.from(new Set([...i.approved, u.id]));
    const ready =
      i.via !== "link" ||
      (await roster(g.id)).every((m) => approved.includes(m.id));
    await query(
      sql`update invite set approved=${approved}::text[],ready=${ready} where gid=${g.id} and uid=${d.id}`,
    );
    if (!ready) return;
    await notify([d.id], "Приглашение в группу", "/group");
  },
);
route(
  "POST groups/departure",
  z.strictObject({ date: z.union([z.literal(""), z.iso.date()]) }),
  async (d, u) => {
    const g = await membership(u.id);
    check(
      !d.date || d.date >= new Date().toISOString().slice(0, 10),
      "Дата в прошлом",
    );
    await query(
      sql`delete from vacancy v using tenure t where t.id=v.period and t.ended is null and v.leaver=${u.id} and t.gid=${g.id}`,
    );
    await query(
      sql`update member set leaves_on=${d.date || null}::date where uid=${u.id}`,
    );
    await notify(
      (await roster(g.id)).filter((m) => m.id !== u.id).map((m) => m.id),
      "Изменились планы выезда",
      "/group",
    );
  },
);
route(
  "POST groups/living",
  z.strictObject({ living: z.boolean() }),
  async (d, u) => {
    const g = await membership(u.id);
    check(g.leader === u.id, "Только лидер", 403);
    await query(sql`update team set living=${d.living} where id=${g.id}`);
  },
);
