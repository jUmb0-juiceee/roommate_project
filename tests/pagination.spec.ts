import { test, expect } from "./fixture";
import { query, sql } from "../apps/api/db";
import { user } from "./helpers";
test("SQL prefilter, stable ranking, no private fields, pagination across batches", async ({
  page,
}) => {
  const price = 500000 + Math.floor(Math.random() * 8000000);
  const uid = await user(page, "Сосед", { budget: price });
  await query(sql`insert into account(email,name,hash,state,city,districts,budget,startdate,enddate,profile)
 select gen_random_uuid()::text||'@user.test','Кандидат '||n,hash,case when n>121 then 'Скрыта' else state end, city,districts,budget,startdate,enddate,
 profile||jsonb_build_object('name','Кандидат '||n,'entry',123,'low',100)
 from account cross join generate_series(1,130) n where id=${uid}`);
  const get = async (pageNo: number) => {
    const response = await page.request.get(
      "/api/v1/people?min=" + price + "&max=" + price + "&page=" + pageNo,
    );
    expect(response.status()).toBe(200);
    return response.json();
  };
  const first = await get(0);
  expect(first).toHaveLength(20);
  expect(first).toEqual(await get(0));
  expect(first[0].score).toBe(100);
  const all = [...first];
  for (let n = 1; n < 7; n++) all.push(...(await get(n)));
  expect(all).toHaveLength(121);
  expect(new Set(all.map((x) => x.id)).size).toBe(121);
  for (const x of all)
    for (const key of [
      "email",
      "hash",
      "entry",
      "low",
      "role",
      "sleepRule",
      "seen",
    ])
      expect(x).not.toHaveProperty(key);
  await query(sql`insert into account(email,name,hash,state,city,districts,budget,startdate,enddate,profile)
 select gen_random_uuid()::text||'@user.test','Кандидат '||n,hash,state,city,districts,budget,startdate,enddate,profile
 from account cross join generate_series(131,1510) n where id=${uid}`);
  const last = await get(75);
  expect(last).toHaveLength(1);
  expect(first.map((x: { id: string }) => x.id)).not.toContain(last[0].id);
  expect(await get(76)).toHaveLength(0);
  expect((await page.request.get("/api/v1/people?page=-1")).status()).toBe(400);
});
