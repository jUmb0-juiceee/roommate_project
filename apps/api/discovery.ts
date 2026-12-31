import { budgetWindow } from "./ranking";
import { z } from "zod";
import { page, id } from "./routes";
import { one, sql, query, check, Row } from "./db";
import { active } from "./contact";
import { visibleExtras, money, text, Profile } from "../../packages/contracts";
import { match } from "./matching";
import { recruiting } from "./groups";
import { assessThird } from "./group-policy";
export const filters = z.strictObject({
  page,
  scope: z.enum(["all", "in", "out", "skip", "saved", "groups"]).default("all"),
  district: text.optional(),
  city: text.optional(),
  goal: text.optional(),
  pet: text.optional(),
  smoke: text.optional(),
  min: money.optional(),
  max: money.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sort: text.optional(),
  months: z.coerce.number().int().min(1).max(120).optional(),
  hobby: text.optional(),
  social: text.optional(),
  id: id.optional(),
});
export function extrasFit(f: Row, p: Row) {
  if (f.months && (f.months < p.min || f.months > p.max)) return false;
  if (!f.hobby && !f.social) return true;
  const extra = visibleExtras(p);
  return (
    (!f.social || extra.social === f.social) &&
    (!f.hobby || extra.interests?.toLowerCase().includes(f.hobby.toLowerCase()))
  );
}

type Filter = z.output<typeof filters>;
interface Candidate {
  id: string;
  profile: Profile;
  seen: string;
  note: string | null;
  grouped: boolean;
}
interface Ranked {
  item: Candidate;
  score: number;
  seen: number;
  scores?: number[];
}
const batchSize = 4000;
async function candidates(
  f: Filter,
  uid: string,
  a: Profile,
  team: Row[] | null,
  after: string,
): Promise<Candidate[]> {
  const groups = f.scope === "groups";
  // One bounded JSON payload avoids Prisma decoding thousands of separate JSON columns.
  const result =
    await one(sql`select json_agg(c)::text payload from (select a.id,a.profile,a.seen,b.note,
 ${(f.scope === "in" || groups) && !team ? sql`exists(select from member where uid=a.id)` : sql`false`} as grouped from account a
 left join candidate b on b.target=a.id and b.uid=${uid} left join interest i on i.src=${uid} and i.dst=a.id and (i.until is null or i.until>now())
 where a.state='Активна' and a.status='active' and a.id<>${uid} and a.city=${a.city} and a.id>${after}
 and a.startdate<=${a.enddate}::date and a.enddate>=${a.startdate}::date
 and a.budget between ${f.min || 0} and ${f.max ?? 10000000}
 and not exists(select from barriers where src=${uid} and dst=a.id)
 and not exists(select from chat where not closed and chat.a=least(${uid},a.id) and chat.b=greatest(${uid},a.id))
 and (not exists(select from member where uid=a.id) ${!team && (f.scope === "in" || groups) ? sql`or exists(select from team t where t.leader=a.id and cardinality(t.recruiting)=2)` : sql``})
 ${team ? sql`and not exists(select from barriers where src=any(${team.map((p) => p.id)}::text[]) and dst=a.id)` : sql``}
 ${f.id ? sql`and a.id=${f.id}` : sql``}
 ${groups ? sql`and i.kind is null and exists(select from team t where t.leader=a.id and cardinality(t.recruiting)=2)` : f.scope === "saved" ? sql`and b.uid is not null` : f.scope === "in" ? sql`and exists(select from interest where src=a.id and dst=${uid} and kind='like') and i.kind is null` : f.scope === "all" ? sql`and i.kind is null` : sql`and i.kind=${f.scope === "out" ? "like" : "skip"}`}
 ${f.city ? sql`and a.city=${f.city}` : sql``}${f.district ? sql`and (${f.district}=any(a.districts) or cardinality(a.districts)=0)` : sql``}
 ${f.from ? sql`and a.enddate>=${f.from}::date` : sql``}${f.to ? sql`and a.startdate<=${f.to}::date` : sql``}
 ${f.goal ? sql`and profile->>'goal'=${f.goal}` : sql``}${f.pet ? sql`and profile->>'pet'=${f.pet}` : sql``}${f.smoke ? sql`and profile->>'smoke'=${f.smoke}` : sql``}
 ${a.pets === "Нельзя" ? sql`and profile->>'pet'='Нет'` : sql``}
${a.smoking === "Нельзя" ? sql`and profile->>'smoke'='Нет'` : sql``}
order by a.id limit ${batchSize}::int)c`);
  return result.payload ? JSON.parse(result.payload) : [];
}
async function pairs(ids: string[], uid: string) {
  const out = new Map<string, { profile: Profile }[]>();
  if (!ids.length) return out;
  const members = await query<{
    leader: string;
    profile: Profile;
  }>(sql`select t.leader,a.profile from team t join member m on m.gid=t.id join account a on a.id=m.uid
where t.leader=any(${ids}::text[]) and cardinality(t.recruiting)=2
and not exists(select from member x join barriers b on b.dst=x.uid where x.gid=t.id and b.src=${uid})
order by t.leader,m.joined,a.id`);
  for (const member of members) {
    const group = out.get(member.leader) ?? [];
    group.push(member);
    out.set(member.leader, group);
  }
  return out;
}
export async function searchPeople(f: Filter, uid: string) {
  const a: Profile = await active(uid),
    team = await recruiting(uid),
    limit = 20 * (f.page + 1);
  if (f.scope === "groups") check(!team, "Группа уже сформирована");
  const assess = team ? assessThird(team) : null;
  let rows: Ranked[] = [],
    after = "";
  // Probe a narrow interval first. It is safe to stop only after proving that
  // no unseen profile could tie the last row, including rounding up at .5.
  let probe =
    !team && f.scope === "all" && !f.id && !f.sort && limit <= 500
      ? budgetWindow(a.budget, 99)
      : null;
  if (
    probe &&
    (((f.min ?? 0) >= probe.low && (f.max ?? 10000000) <= probe.high) ||
      (f.min ?? 0) > probe.high ||
      (f.max ?? 10000000) < probe.low)
  )
    probe = null;
  if (probe) {
    const { drift } = await one<{ drift: boolean }>(
      sql`select exists(select from account where city=${a.city} and state='Активна' and status='active' and (profile->>'budget') is distinct from budget::text) drift`,
    );
    if (drift) probe = null;
  }
  let scan = f;
  const restrict = (range: NonNullable<typeof probe>) => ({
    ...f,
    min: Math.max(f.min ?? 0, range.low),
    max: Math.min(f.max ?? 10000000, range.high),
  });
  if (probe) scan = restrict(probe);
  for (;;) {
    const batch = await candidates(scan, uid, a, team, after);
    const grouped = await pairs(
      batch.filter((x) => x.grouped).map((x) => x.id),
      uid,
    );
    for (const item of batch) {
      const p = item.profile;
      if (!extrasFit(f, p)) continue;
      let scores: number[] | undefined;
      let score: number;
      if (item.grouped) {
        const group = grouped.get(item.id);
        if (group?.length !== 2) continue;
        const result = assessThird(group)(a);
        if (!result) continue;
        scores = result;
        score = Math.min(...result);
      } else if (assess) {
        const result = assess(p);
        if (!result) continue;
        score = Math.min(...result);
      } else {
        const result = match(a, p);
        if (!result) continue;
        score = result.score ?? 0;
      }
      rows.push({
        item,
        score,
        seen: Date.parse(item.seen),
        scores,
      });
    }
    rows.sort(
      (a, b) =>
        (f.sort === "Бюджет"
          ? a.item.profile.budget - b.item.profile.budget
          : f.sort === "Свежие"
            ? 0
            : b.score - a.score) ||
        b.seen - a.seen ||
        a.item.id.localeCompare(b.item.id),
    );
    rows = rows.slice(0, limit);
    if (probe) {
      probe = null;
      const cutoff = rows.length === limit ? rows[limit - 1].score : 0;
      if (cutoff < 99) {
        const range = budgetWindow(a.budget, cutoff);
        scan = range ? restrict(range) : f;
        // Restart in the wider interval with the same stable cursor semantics.
        rows = [];
        after = "";
        continue;
      }
    }
    if (batch.length < batchSize) break;
    after = batch[batch.length - 1].id;
  }
  return rows.slice(f.page * 20).map(({ item, score, scores }) => {
    const p = item.profile;
    const {
      name,
      avatar,
      age,
      bio,
      city,
      districts,
      goal,
      startdate,
      enddate,
      budget,
      size,
      sleep,
      clean,
      noise,
      guests,
      smoke,
      pet,
    } = p;
    return {
      id: item.id,
      saved: item.note !== null,
      note: item.note,
      extras: visibleExtras(p),
      gallery: p.gallery,
      common: districts.filter((d: string) => a.districts.includes(d)),
      window: [
        a.startdate > startdate ? a.startdate : startdate,
        a.enddate < enddate ? a.enddate : enddate,
      ],
      difference: budget - a.budget,
      third: item.grouped || !!team,
      groupScores: scores,

      name,
      avatar,
      age,
      bio,
      city,
      districts,
      goal,
      startdate,
      enddate,
      budget,
      size,
      sleep,
      clean,
      noise,
      guests,
      smoke,
      pet,
      score,
      breakdown: match(a, p)?.breakdown,
    };
  });
}
