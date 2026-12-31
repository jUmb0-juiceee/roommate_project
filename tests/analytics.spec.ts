import { test, expect } from "./fixture";
import { user, ok, post, persona, password } from "./helpers";
import { atomic, query, sql } from "../apps/api/db";
import { track, delivery, expireEvents } from "../apps/api/analytics";
import {
  funnelResponse,
  funnelSteps,
  privacyResponse,
} from "../packages/contracts/analytics";
const enabled = process.env.PRODUCT_ANALYTICS === "true";
async function names(uid: string) {
  return (
    await query<{ name: string }>(
      sql`select e.name from product_event e join product_actor a on a.id=e.actor where a.uid=${uid} order by e.id`,
    )
  ).map((e) => e.name);
}
test("business events, replay, withdrawal and deletion", async ({
  page,
  browser,
}) => {
  const a = page.request,
    x = await user(page, "Мира"),
    b = await browser.newPage(),
    y = await user(b, "Пётр");
  expect(
    privacyResponse.parse(
      await (await a.get("/api/v1/privacy/analytics")).json(),
    ),
  ).toEqual({ enabled, optOut: false });
  expect(
    (await post(a, "privacy/analytics", { optOut: false, email: "x" })).ok(),
  ).toBe(false);
  await ok(a, "profile", { state: "Активна", data: persona });
  for (let i = 0; i < 2; i++)
    await ok(a, "interests", { id: y, action: "like" });
  const { id } = await ok(b.request, "interests", { id: x, action: "like" });
  const msg = { id, body: "Привет", nonce: crypto.randomUUID() };
  for (let i = 0; i < 2; i++) await ok(a, "messages/send", msg);
  expect((await a.get("/api/v1/messages?id=" + id)).ok()).toBe(true);
  expect(await names(x)).toEqual(enabled ? funnelSteps : []);
  await ok(a, "privacy/analytics", { optOut: true });
  await ok(a, "messages/send", { id, body: "Второе" });
  expect(await names(x)).toEqual([]);
  await ok(a, "privacy/analytics", { optOut: false });
  await ok(a, "messages/send", { id, body: "Третье" });
  expect(await names(x)).toEqual(enabled ? ["message_sent"] : []);
  await ok(a, "account/delete", { password, confirm: "УДАЛИТЬ" });
  expect(await names(x)).toEqual([]);
});
test("analytics rollback, conflict, failed delivery, expiry", async ({
  page,
}) => {
  const uid = await user(page, "Тимур"),
    op = crypto.randomUUID();
  await expect(
    atomic(async () => {
      track(uid, "group_created");
      throw Error("rollback");
    }),
  ).rejects.toThrow("rollback");
  const before = delivery.failed;
  await atomic(async () => {
    track(uid, "message_sent", op);
    track(uid, "message_sent", op);
    track(uid, "message_sent", "invalid");
  });
  expect(delivery.failed - before).toBe(enabled ? 1 : 0);
  expect(await names(uid)).toEqual(
    enabled ? ["user_registered", "profile_completed", "message_sent"] : [],
  );
  await query(
    sql`update product_event set recorded=now()-interval '500 days' where operation=${op}::uuid`,
  );
  await expireEvents();
  expect(await names(uid)).not.toContain("message_sent");
});
test("registration funnel guards, environment and exclusive deadline", async ({
  page,
  browser,
  request,
}) => {
  const path =
    "/api/v1/admin/product-funnel?from=2001-01-01&to=2001-01-01&days=1";
  expect((await request.get(path)).status()).toBe(401);
  const uid = await user(page, "Модератор", {}, "moderator");
  expect((await page.request.get(path)).status()).toBe(403);
  const a = await browser.newPage();
  await user(a, "Админ", {}, "admin");
  expect((await a.request.get(path + "0x")).ok()).toBe(false);
  const count = async () =>
    funnelResponse
      .parse(await (await a.request.get(path)).json())
      .steps.map((s) => s.users);
  const initial = await count();
  try {
    await query(
      sql`update product_event set occurred=case when name='user_registered' then '2001-01-01'::timestamptz else '2001-01-02'::timestamptz end where actor=(select id from product_actor where uid=${uid})`,
    );
    expect(await count()).toEqual(initial.map((v, i) => v + Number(i === 0)));
    await query(
      sql`update product_event set occurred='2001-01-01 01:00Z' where actor=(select id from product_actor where uid=${uid}) and name='profile_completed'`,
    );
    expect(await count()).toEqual(initial.map((v, i) => v + Number(i < 2)));
    expect(initial.length).toBe(enabled ? 5 : 0);
    if (enabled) {
      const add = async (name: string, hour: number, environment = "test") =>
        query(sql`insert into product_event(actor,name,operation,version,environment,occurred)
       select id,${name},gen_random_uuid(),1,${environment},'2001-01-01 00:00Z'::timestamptz+${hour}::int*interval '1 hour' from product_actor where uid=${uid}`);
      await add("interest_sent", 0);
      await add("mutual_match_created", 3);
      await add("message_sent", 4);
      await add("interest_sent", 2, "demo");
      expect(await count()).toEqual(initial.map((v, i) => v + Number(i < 2)));
      await add("interest_sent", 2);
      await add("message_sent", 5);
      expect(await count()).toEqual(initial.map((v) => v + 1));
    }
  } finally {
    await ok(page.request, "privacy/analytics", { optOut: true });
    expect(await count()).toEqual(initial);
  }
});
