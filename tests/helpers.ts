import { APIRequestContext, expect, Page } from "@playwright/test";
import { query, sql } from "../apps/api/db";
export const password = "Example!12345";
export const persona = {
  name: "Мира",
  city: "Санкт-Петербург",
  districts: ["Невский"],
  districtRule: "Строго",
  goal: "Сосед",
  budget: 45000,
  basis: "Все расходы",
  startdate: "2030-01-01",
  enddate: "2030-03-01",
  min: 6,
  max: 12,
  size: "2 или 3",
  sleep: "Ранний",
  clean: "2",
  noise: "2",
  guests: "2",
  sleepRule: "Желательно",
  cleanRule: "Желательно",
  noiseRule: "Желательно",
  guestsRule: "Желательно",
  pet: "Нет",
  pets: "Нельзя",
  smoke: "Нет",
  smoking: "Нельзя",
};
export function guard() {
  if (!process.env.DATABASE_URL?.endsWith("/room_test"))
    throw Error("Use room_test");
}
export function post(r: APIRequestContext, path: string, data: object = {}) {
  return r.post("/api/v1/" + path, {
    data,
    headers: { origin: "http://127.0.0.1:3000", "x-roommate": "1" },
  });
}
export async function ok(
  r: APIRequestContext,
  path: string,
  data: object = {},
) {
  const res = await post(r, path, data);
  expect(res.status(), path + (await res.text())).toBe(200);
  return res.json();
}
export async function user(
  p: Page,
  name: string,
  override: object = {},
  role = "user",
) {
  guard();
  const email = crypto.randomUUID() + "@user.test";
  const { id } = await ok(p.request, "auth/register", {
    email,
    password,
    name,
    terms: "on",
    adult: "on",
  });
  await ok(p.request, "profile", {
    data: { ...persona, name, ...override },
    state: "Активна",
  });
  if (role !== "user")
    await query(sql`update account set role=${role} where id=${id}`);
  return id;
}
export const listing = {
  title: "Квартира " + Date.now(),
  kind: "Квартира",
  district: "Невский",
  city: "Санкт-Петербург",
  rent: 60000,
  capacity: 3,
  available: "2029-01-01",
  photos: [],
  details: {
    description: "Светлая квартира",
    role: "Собственник",
    months: 6,
    furniture: "Да",
    pet: "Да",
    smoke: "Нет",
    sharing: "Да",
    contact: "В чате",
    utilities: "Включены",
    deposit: 0,
    fee: "Нет",
    regular: 0,
    once: 0,
    rights: "on",
  },
};
