import { z } from "zod";
import { route, id, byId } from "./routes";
import { one, query, sql, check, first } from "./db";
import { saved, changedAllocation } from "./shortlist";
import { roster } from "./groups";
import { cost } from "./cost";
async function context(sid: string, uid: string) {
  const s = await saved(sid, uid);
  check(s.lid && s.gid);
  const l = await one(
    sql`select revision,rent,kind,details,capacity from listing where id=${s.lid} and state='Опубликовано' and expires>now()`,
  );
  const members = await roster(s.gid);
  check(
    members.length > 1 && l.capacity >= members.length,
    "Не хватает мест или участников",
  );
  const c = cost(l, members.length);
  check(!c.monthlyUnknown, "Сначала уточните КУ");
  return { members, c, l };
}
route("GET allocation", byId, async (d, u) => {
  const { members, c, l } = await context(d.id, u.id);
  const proposal = await first(
    sql`select version,shares,extras,approvals from allocation where sid=${d.id} and revision=${l.revision}`,
  );
  return {
    revision: l.revision,
    total: c.monthly,
    rent: c.rent,
    deposit: c.entryUnknown ? null : l.details.deposit * 100,
    extraTotal: c.entryUnknown ? null : c.entry - c.monthly,
    proposal,
    members: members.map((m, i) => ({
      id: m.id,
      name: m.name,
      extra: proposal?.extras?.[m.id] ?? c.extra[i],
      share: proposal?.shares[m.id] ?? c.shares[i],
      over: (proposal?.shares[m.id] ?? c.shares[i]) > m.profile.budget * 100,
    })),
  };
});
route(
  "POST allocation",
  z.strictObject({
    id,
    revision: z.number().int(),
    version: z.number().int(),
    extras: z.record(id, z.number().int().min(0).max(10000000000)).optional(),
    shares: z.record(id, z.number().int().min(0).max(10000000000)),
  }),
  async (d, u) => {
    const { members, c, l } = await context(d.id, u.id);
    check(
      d.revision === l.revision &&
        Object.keys(d.shares).length === members.length &&
        members.reduce((sum, m) => sum + d.shares[m.id], 0) === c.monthly,
      "Доли должны совпасть с расходами до копейки",
    );
    if (d.extras)
      check(
        !c.entryUnknown &&
          Object.keys(d.extras).length === members.length &&
          members.reduce((sum, m) => sum + d.extras![m.id], 0) ===
            c.entry - c.monthly,
        "Проверьте сумму разовых расходов",
      );
    const prior = await first(
      sql`select version from allocation where sid=${d.id} and revision=${l.revision}`,
    );
    check((prior?.version || 0) === d.version, "Обновите расчёт");
    if (prior) await changedAllocation(d.id, true);
    await query(
      sql`insert into allocation(sid,revision,shares,extras) values(${d.id},${l.revision}::int,${JSON.stringify(d.shares)}::jsonb,${d.extras ? JSON.stringify(d.extras) : null}::jsonb) on conflict(sid) do update set extras=excluded.extras, version=allocation.version+1,approvals='{}',shares=excluded.shares,revision=excluded.revision`,
    );
  },
);
route(
  "POST allocation/approve",
  z.strictObject({ id, version: z.number().int() }),
  async (d, u) => {
    const { l, members } = await context(d.id, u.id);
    const result = await one(
      sql`update allocation set approvals=array_append(approvals,${u.id}) where sid=${d.id} and version=${d.version} and revision=${l.revision} and not (${u.id}=any(approvals)) returning version,cardinality(approvals) as count`,
    );
    if (result.count === members.length) await changedAllocation(d.id, false);
    return { version: result.version };
  },
);

route(
  "POST allocation/revoke",
  z.strictObject({ id, version: z.number().int() }),
  async (d, u) => {
    const { l } = await context(d.id, u.id);
    const result = await one(
      sql`update allocation set approvals=array_remove(approvals,${u.id}) where sid=${d.id} and version=${d.version} and revision=${l.revision} and ${u.id}=any(approvals) returning version`,
    );
    await changedAllocation(d.id, true);
    return result;
  },
);
