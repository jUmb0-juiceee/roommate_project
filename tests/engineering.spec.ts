import {
  filters as originalFilters,
  searchPeople as originalSearch,
} from "./reference/discovery";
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
  expect((await read()).map((x) => x.score)).toEqual([100, 100, 100, 100, 98]);
  expect((await read())[3].extras).not.toHaveProperty("interests");
  await query(
    sql`insert into interest(src,dst,kind) values(${uid},${ids[0]},'like'),(${uid},${ids[1]},'skip'),(${ids[2]},${uid},'like')`,
  );
  await query(
    sql`insert into candidate(uid,target,note) values(${uid},${ids[7]},'Моя заметка')`,
  );
  for (const scope of ["in", "out", "saved", "skip", "all"]) {
    const params = { min: String(price), max: String(price + 1), scope };
    const actual = await page.request.get("/api/v1/people", { params });
    expect(actual.ok()).toBe(true);
    const original = await originalSearch(originalFilters.parse(params), uid);
    expect(original.length).toBeGreaterThan(0);
    expect(await actual.json()).toEqual(JSON.parse(JSON.stringify(original)));
  }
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

import { atomic, onRollback, one } from "../apps/api/db";
import { maintain } from "../apps/api/maintenance";
import { apiFailure, balanceResponse } from "../packages/contracts/api";
test("period contract, request id, metrics and closed financial access", async ({
  page,
  browser,
}) => {
  const other = await browser.newPage();
  await user(page, "Лена");
  await ok(page.request, "groups");
  const [period] = await (await page.request.get("/api/v1/periods")).json();
  const res = await page.request.get("/api/v1/balance");
  expect(balanceResponse.parse(await res.json()).summary).toHaveLength(1);
  await user(other, "Света");
  for (const route of ["journal", "settlement", "ledger"]) {
    const denial = await other.request.get(
      "/api/v1/" + route + "?period=" + period.id,
    );
    expect(denial.status()).toBe(404);
    const error = apiFailure.parse(await denial.json());
    expect(error.requestId).toBeTruthy();
    expect(error.requestId).toBe(denial.headers()["x-request-id"]);
    expect(error.message).not.toContain("SELECT");
  }
  expect((await other.request.get("/api/v1/admin/metrics")).status()).toBe(403);
  await other.close();
});
test("transaction rollback compensation, exclusion and reminder replay", async ({
  page,
}) => {
  const uid = await user(page, "Рита");
  await ok(page.request, "groups");
  const receipt = crypto.randomUUID();
  let rolledBack = false;
  await expect(
    atomic(async () => {
      onRollback(async () => {
        rolledBack = true;
      });
      await query(
        sql`insert into notice(uid,body,path) values(${uid},${receipt},'/group')`,
      );
      throw Error("rollback");
    }),
  ).rejects.toThrow("rollback");
  expect(rolledBack).toBe(true);
  expect(
    await query(sql`select id from notice where body=${receipt}`),
  ).toHaveLength(0);
  await atomic(async () => {
    // The periodic worker may already be running. Wait for it before testing contention.
    const lock = await one(
      sql`select true acquired from pg_advisory_xact_lock(760006)`,
    );
    expect(lock.acquired).toBe(true);
    expect(await maintain()).toBe(false);
  });
  await query(
    sql`insert into saved(uid,title,url,price,deadline) values(${uid},'Срок','https://example.org/test',10000,current_date)`,
  );
  await Promise.all([maintain(), maintain()]);
  await maintain();
  expect(
    await query(
      sql`select id from notice where uid=${uid} and body='Срок по варианту жилья'`,
    ),
  ).toHaveLength(1);
});

for (const reason of ["block", "logout"])
  test(
    "stream sends no content and revokes after " + reason,
    async ({ page: a, browser }) => {
      const b = await browser.newPage(),
        stranger = await browser.newPage();
      const x = await user(a, "Кира"),
        y = await user(b, "Макс");
      await user(stranger, "Нина");
      await ok(a.request, "interests", { id: y, action: "like" });
      const { id } = await ok(b.request, "interests", {
        id: x,
        action: "like",
      });
      const origin =
        process.env.SECOND_API === "1"
          ? "http://127.0.0.1:4001"
          : "http://127.0.0.1:4000";
      const path = origin + "/api/v1/messages/stream?id=" + id;
      expect(
        (await stranger.request.get(path, { timeout: 5000 })).status(),
      ).toBe(404);
      const cookie = (await a.context().cookies()).find(
        (c) => c.name === "rm",
      )!;
      const response = await fetch(path, {
        headers: { cookie: "rm=" + cookie.value },
        signal: AbortSignal.timeout(20000),
      });
      expect(response.headers.get("content-type")).toContain(
        "text/event-stream",
      );
      const stream = response
        .body!.pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      async function event() {
        while (!buffer.includes("data: ")) {
          const { value, done } = await stream.read();
          if (done) throw Error("Disconnected");
          buffer += value;
        }
        const data = buffer.split("data: ")[1].split("\n")[0];
        buffer = "";
        return data;
      }
      try {
        expect(await event()).toBe("sync");
        await ok(b.request, "messages/send", { id, body: "Приватный текст" });
        expect(await event()).toBe("sync");
        if (reason === "block") await ok(b.request, "block", { id: x });
        else await ok(a.request, "auth/logout");
        expect(await event()).toBe("revoked");
        expect(
          (
            await a.request.get(path, {
              headers: { cookie: "rm=" + cookie.value },
              timeout: 5000,
            })
          ).ok(),
        ).toBe(false);
      } finally {
        await stream.cancel();
        await b.close();
        await stranger.close();
      }
    },
  );
