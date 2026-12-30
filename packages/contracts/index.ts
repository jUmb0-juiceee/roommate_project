import { z } from "zod";
export const goals = [
  "Сосед",
  "Квартира",
  "Комната",
  "Подселение",
  "Ищу группу",
  "Будущий переезд",
  "Ищу замену",
] as const;
export const yes = ["Да", "Нет"] as const;
export const rules = ["Строго", "Желательно", "Неважно"] as const;
export const habits = ["sleep", "clean", "noise", "guests"] as const;
export const money = z.coerce.number().int().min(0).max(10000000);
export const text = z.string().trim().min(1).max(100);
export const optional = (s: z.ZodType) =>
  z.union([z.literal(""), s]).optional();
export const extraFields = {
  interests: "Интересы",
  work: "Учёба или работа",
  employment: "Занятость",
  routine: "Распорядок дня",
  social: "Общение",
  leisure: "Досуг",
  cooking: "Готовка",
  shared: "Общие помещения",
  experience: "Опыт аренды",
  ideal: "Идеальный сосед",
  remote: "Работа из дома",
};
export const socialLevels = [
  "Личное пространство",
  "По ситуации",
  "Люблю общение",
] as const;
export function visibleExtras(p: Record<string, any>) {
  return Object.fromEntries(
    Object.keys(extraFields)
      .filter((k) => p[k] && !p.hidden?.includes(k))
      .map((k) => [k, p[k]]),
  );
}
export const profile = z.strictObject({
  name: text,
  bio: z.string().max(800).optional(),
  age: optional(z.coerce.number().int().min(18).max(120)),
  city: text,
  goal: z.enum(goals),
  districts: z.array(text).max(30),
  districtRule: z.enum(rules),
  budget: money.min(1),
  low: optional(money),
  entry: optional(money),
  basis: z.enum(["Все расходы", "Только аренда"]),
  startdate: z.iso.date(),
  enddate: z.iso.date(),
  min: z.coerce.number().int().min(1).max(120),
  max: z.coerce.number().int().min(1).max(120),
  size: z.enum(["2", "3", "2 или 3"]),
  sleep: z.enum(["Ранний", "Поздний", "Гибкий"]),
  sleepRule: z.enum(rules),
  clean: z.enum(["1", "2", "3"]),
  cleanRule: z.enum(rules),
  noise: z.enum(["1", "2", "3"]),
  noiseRule: z.enum(rules),
  guests: z.enum(["1", "2", "3"]),
  guestsRule: z.enum(rules),
  pet: z.enum(yes),
  smoke: z.enum(yes),
  pets: z.enum(["Можно", "Нежелательно", "Нельзя"]),
  smoking: z.enum(["Можно", "Нежелательно", "Нельзя"]),
  remote: optional(z.enum(yes)),
  interests: text.optional(),
  work: text.optional(),
  employment: text.optional(),
  routine: text.optional(),
  social: z.enum(socialLevels).optional(),
  leisure: text.optional(),
  cooking: text.optional(),
  shared: text.optional(),
  experience: text.optional(),
  ideal: text.optional(),
  hidden: z
    .array(z.enum(Object.keys(extraFields)))
    .max(11)
    .optional(),
  gallery: z.array(z.uuid()).max(4).optional(),
  avatar: optional(z.string().uuid()),
});
export const complete = profile.refine(
  (x) =>
    x.startdate <= x.enddate &&
    x.min <= x.max &&
    Number(x.low || 0) <= x.budget &&
    new Set(x.districts).size === x.districts.length,
  "Проверьте диапазоны и районы",
);
export type Profile = z.infer<typeof profile>;
export interface Me {
  id: string;
  name: string;
  state: string;
  role: string;
  unread: number;
  messages: number;
}

export const equipment = {
  washer: "Стиральная машина",
  dishwasher: "Посудомоечная машина",
  internet: "Интернет",
  desk: "Рабочее место",
  balcony: "Балкон",
  lift: "Лифт",
  parking: "Парковка",
  bike: "Хранение велосипеда",
};
