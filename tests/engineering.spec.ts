import { test, expect } from "./fixture";
import { ok, post, user, persona } from "./helpers";
import { query, sql } from "../apps/api/db";

test("exact ranking, recency ties, strict exclusions, hidden filters and blocks", async ({
  page,
}) => {
  const price = 9000000 + Math.floor(Math.random() * 900000);
  const uid = await user(page, "Таня", { budget: price });
  const ids = Array.from({ length: 10 }, () => crypto.randomUUID()).sort();
  const rows = [
    {},
    {},
    { budget: price + 1 },
    { noise: "3" },
    { pet: "Да" },
    { districts: ["Кировский"] },
    { min: 13, max: 16 },
    { hidden: ["interests"] },
    { smoke: "Да" },
    {},
  ];
  for (const [i, record] of rows.entries()) {
    const p = {
      ...persona,
      name: "Сосед " + i,
      budget: price,
      interests: "Шахматы",
      ...record,
    };
    await query(
      sql`insert into account(id,name,email,hash,city,districts,budget,state,startdate,enddate,profile,seen) values(${ids[i]},${p.name},${ids[i] + "@example.invalid"},'disabled',${p.city},${p.districts}::text[],${p.budget}::int,'Активна',${p.startdate}::date,${p.enddate}::date,${JSON.stringify(p)}::jsonb,timestamp '2026-01-01'+${i === 2 ? 2 : i === 3 ? 4 : 1}::int*interval '1 minute')`,
    );
  }
  await query(sql`insert into blocked values(${ids[9]},${uid})`);
  const read = async (extra = "") =>
    (
      (await (
        await page.request.get(
          "/api/v1/people?min=" + price + "&max=" + (price + 1) + extra,
        )
      ).json()) as { id: string; score: number; extras: object }[]
    ).filter((x) => ids.some((id) => id === x.id));
  const order = async (extra: string) =>
    (await read(extra)).map((x) => ids.findIndex((id) => id === x.id));
  expect(await order("")).toEqual([2, 0, 1, 7, 3]);
  expect(await order("&sort=Свежие")).toEqual([3, 2, 0, 1, 7]);
  expect(await order("&sort=Бюджет")).toEqual([3, 0, 1, 7, 2]);
  expect(await order("&hobby=шах")).toEqual([2, 0, 1, 3]);
  expect((await read())[3].extras).not.toHaveProperty("interests");
  expect((await read()).map((x) => x.score)).toEqual([100, 100, 100, 100, 98]);
});
test("private bookmarks, request origin and strict payload boundaries", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage();
  await user(a, "Кира");
  await user(b, "Макс");
  const data = {
    title: "Квартира",
    price: 45000,
    url: "https://example.org/a",
  };
  const { id } = await ok(a.request, "bookmarks", data);
  for (const url of [
    "https://name:password@example.org",
    "file:///tmp/example",
    "javascript:void(0)",
  ])
    expect(
      (await post(a.request, "bookmarks", { ...data, url })).status(),
    ).toBe(400);
  expect(
    (await post(b.request, "bookmarks", { ...data, id, version: 1 })).ok(),
  ).toBe(false);
  expect((await b.request.get("/api/v1/compare?ids=" + id)).status()).toBe(404);
  for (const origin of ["null", "https://example.org"])
    expect(
      (
        await a.request.post("/api/v1/auth/logout", {
          headers: { origin, "x-roommate": "1" },
          data: {},
        })
      ).status(),
    ).toBe(403);
  expect((await a.request.get("/api/v1/auth/me")).ok()).toBe(true);
  expect(
    (
      await post(a.request, "media/upload", {
        purpose: "private",
        data: "data:image/png;base64,AAAA",
      })
    ).status(),
  ).toBe(422);
  await b.close();
});
