import { z } from "zod";
import { id } from "./routes";
import { one, sql, Row } from "./db";
import { assets, area } from "./identity";
import { stopRequests } from "./groups";
import { money, text, optional, yes } from "../../packages/contracts";
export const count = z.coerce.number().int().min(1).max(20);
export const kind = z.enum(["Квартира", "Комната", "Место"]);
const details = z
  .strictObject({
    description: z.string().trim().min(5).max(3000),
    role: z.enum(["Собственник", "Представитель", "Жилец"]),
    floor: optional(z.coerce.number().int().min(1).max(200)),
    floors: optional(z.coerce.number().int().min(1).max(200)),
    bath: optional(z.enum(["Раздельный", "Совмещённый"])),
    guestPolicy: z.string().max(100).optional(),
    washer: optional(z.enum(yes)),
    dishwasher: optional(z.enum(yes)),
    internet: optional(z.enum(yes)),
    desk: optional(z.enum(yes)),
    balcony: optional(z.enum(yes)),
    lift: optional(z.enum(yes)),
    parking: optional(z.enum(yes)),
    bike: optional(z.enum(yes)),
    metro: z.string().max(80).optional(),
    location: z.string().max(120).optional(),
    rooms: optional(count),
    area: optional(z.coerce.number().min(1).max(3000)),
    months: z.coerce.number().int().min(1).max(120),
    furniture: z.enum(yes),
    pet: z.enum(yes),
    smoke: z.enum(yes),
    sharing: z.enum(["Да", "Нет", "Уточнить"]),
    contact: text,
    utilities: z.enum(["Включены", "Отдельно", "Неизвестно"]),
    utility: optional(money),
    deposit: optional(money),
    fee: z.enum(["Нет", "Процент", "Сумма", "Неизвестно"]),
    amount: optional(money),
    regular: money,
    once: money,
    rights: z.literal("on"),
    permission: z.literal("on").optional(),
  })
  .refine(
    (d) =>
      (d.utilities !== "Отдельно" || typeof d.utility === "number") &&
      (!["Процент", "Сумма"].includes(d.fee) ||
        (typeof d.amount === "number" &&
          (d.fee !== "Процент" || d.amount <= 100))) &&
      (d.role !== "Жилец" || d.permission === "on"),
  );
export const listing = z.strictObject({
  id: id.optional(),
  revision: count.or(z.number().int().positive()).optional(),
  city: text,
  district: text,
  title: text,
  kind,
  rent: money.min(1),
  capacity: count,
  available: z.iso.date(),
  photos: z.array(id).max(8),
  details,
});
export async function saveListing(d: z.output<typeof listing>, u: Row) {
  await assets(d.photos, u.id);
  await area(d.city, [d.district]);
  const json = JSON.stringify(d.details);
  if (!d.id)
    return one(
      sql`insert into listing(owner,city,district,title,kind,rent,capacity,available,details,photos) values(${u.id},${d.city},${d.district},${d.title},${d.kind},${d.rent}::int,${d.capacity}::int,${d.available}::date,${json}::jsonb,${d.photos}::text[]) returning id`,
    );
  const r = await one(
    sql`update listing set city=${d.city},district=${d.district},title=${d.title},kind=${d.kind},rent=${d.rent}::int,capacity=${d.capacity}::int,available=${d.available}::date,details=${json}::jsonb,photos=${d.photos}::text[],revision=revision+1,reason=null,state=case when state in ('Опубликовано','На проверке') then 'На проверке' else 'Черновик' end,updated=now() where id=${d.id} and owner=${u.id} and revision=${d.revision || 0} returning id`,
  );
  await stopRequests(sql`r.lid=${d.id}`, "Изменились условия объявления");
  return r;
}
