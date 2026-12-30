import { z } from "zod";
import { route, id, byId, page } from "./routes";
import { query, check, one, sql, Row } from "./db";
import { money, text } from "../../packages/contracts";
const str = z.string().trim().max(250).optional();
const num = (max = 10000000, min = 0) =>
  z.preprocess(
    (x) => (x === "" ? undefined : x),
    z.coerce.number().int().min(min).max(max).optional(),
  );
const date = z.union([z.literal(""), z.iso.date()]).optional();
export const fields = {
  source: str,
  city: str,
  district: str,
  address: str,
  kind: z.enum(["", "Квартира", "Место", "Комната"]).optional(),
  utility: num(),
  regular: num(),
  deposit: num(),
  commission: num(),
  once: num(),
  rooms: num(100, 1),
  beds: num(100, 1),
  capacity: num(100, 1),
  area: num(10000, 1),
  available: date,
  months: num(240, 1),
  equipment: str,
  limits: str,
  sharing: z.enum(["", "Да", "Нет", "Уточнить"]).optional(),
  description: z.string().max(1200).optional(),
  pros: str,
  cons: str,
  checked: date,
  availability: z
    .enum(["", "Доступно", "Недоступно", "Нужно проверить"])
    .optional(),
};
export const schema = z.strictObject({
  id: id.optional(),
  version: z.coerce.number().int().optional(),
  url: z
    .url({ protocol: /^https?$/ })
    .max(1500)
    .transform((v) => new URL(v))
    .refine((v) => !v.username && !v.password)
    .transform((v) => v.href),
  title: text,
  price: money.min(1),
  note: z.string().max(800).default(""),
  ...fields,
});
export function externalCard(s: Row) {
  const e = s.ext;
  return {
    id: s.id,
    sid: s.id,
    external: true,
    revision: s.ext_version,
    title: s.title,
    rent: s.price,
    kind: e.kind || "Квартира",
    city: e.city,
    district: e.district,
    available: e.available,
    capacity: e.capacity ?? 3,
    ext: e,
    details: {
      ...e,
      utilities:
        e.utility == null || e.regular == null ? "Неизвестно" : "Отдельно",
      utility: e.utility ?? 0,
      regular: e.regular ?? 0,
      fee: e.commission == null ? "Неизвестно" : "Сумма",
      amount: e.commission ?? 0,
      once: e.once ?? 0,
      sharing: e.sharing || "Уточнить",
    },
  };
}
async function period(uid: string, group: boolean) {
  if (!group) return null;
  return (
    await one(
      sql`select id from tenure where ended is null and ${uid}=any(people)`,
    )
  ).id;
}
const ids = z.array(id).min(1).max(3);
route(
  "POST comparisons",
  z.strictObject({
    title: text,
    ids,
    group: z.boolean(),
    id: id.optional(),
    version: z.number().int().optional(),
  }),
  async (d, u) => {
    const tid = await period(u.id, d.group);
    check(
      (
        await query(
          sql`select id from saved where id=any(${d.ids}::text[]) and ${tid ? sql`gid=(select gid from tenure where id=${tid})` : sql`gid is null and uid=${u.id}`}`,
        )
      ).length === d.ids.length,
    );
    if (d.id)
      return one(
        sql`update comparison set title=${d.title},items=${d.ids}::text[],version=version+1 where id=${d.id} and uid=${u.id} and period is not distinct from ${tid}::text and version=${d.version ?? 0}::int returning id`,
      );
    return one(
      sql`insert into comparison(uid,period,title,items) values(${u.id},${tid},${d.title},${d.ids}::text[]) returning id`,
    );
  },
);
route(
  "GET comparisons",
  z.strictObject({ group: z.enum(["0", "1"]), page }),
  async (d, u) => {
    const tid = await period(u.id, d.group === "1");
    return query(
      sql`select id,title,version,array(select s.id from saved s where s.id=any(c.items) and ${tid ? sql`s.gid=(select gid from tenure where id=${tid})` : sql`s.gid is null and s.uid=${u.id}`}) items from comparison c where uid=${u.id} and period is not distinct from ${tid}::text order by created desc limit 20 offset ${20 * d.page}`,
    );
  },
);
route("POST comparisons/remove", byId, async (d, u) =>
  one(
    sql`delete from comparison where uid=${u.id} and id=${d.id} returning id`,
  ),
);
