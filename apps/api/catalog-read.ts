import { z } from "zod";
import { id, page } from "./routes";
import { query, sql, Row } from "./db";
import { money, text } from "../../packages/contracts";
import { cost } from "./cost";
import { kind, count } from "./listing-write";
export const columns = sql`l.id,l.city,l.district,l.kind,l.title,l.rent,l.capacity,l.available::text,l.photos,l.details,l.updated,l.revision,l.expires,l.state,(l.state='Опубликовано' and l.expires>now()) live`;
export const filter = z.strictObject({
  page,
  id: id.optional(),
  city: text.optional(),
  district: text.optional(),
  kind: kind.optional(),
  metro: text.optional(),
  surface: money.optional(),
  areaMax: money.optional(),
  monthly: money.optional(),
  withPhoto: z.literal("Да").optional(),
  equipment: z
    .enum([
      "washer",
      "dishwasher",
      "internet",
      "desk",
      "balcony",
      "lift",
      "parking",
      "bike",
    ])
    .optional(),
  months: count.optional(),
  min: money.optional(),
  max: money.optional(),
  rooms: count.optional(),
  n: count.max(3).optional(),
  date: z.iso.date().optional(),
  pet: text.optional(),
  smoke: text.optional(),
  sharing: text.optional(),
  sort: text.optional(),
  q: text.optional(),
  group: z.literal("Да").optional(),
  state: text.optional(),
});
export async function plans(gid: string) {
  const rows = await query(
    sql`select s.lid,a.revision,a.shares,a.extras,a.approvals from saved s join allocation a on a.sid=s.id join listing l on l.id=s.lid and l.revision=a.revision where s.gid=${gid}`,
  );
  return new Map(rows.map((p) => [p.lid, p]));
}
export function card(l: Row, profiles: Row[] = [], plan?: Row) {
  return {
    ...l,
    costs: Array.from({ length: Math.min(3, l.capacity) }, (_, i) =>
      cost(
        l,
        i + 1,
        i + 1 === profiles.length ? profiles : [],
        i + 1 === profiles.length ? plan : undefined,
      ),
    ),
    occupants: profiles.length || 1,
  };
}
