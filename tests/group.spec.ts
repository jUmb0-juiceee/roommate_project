import { test, expect } from "./fixture";
import { user, ok, post } from "./helpers";
test("B · chat, invite, budget, leave and access", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  const x = await user(a, "Олег"),
    y = await user(b, "Вера"),
    z = await user(c, "Лена");
  expect((await post(a.request, "groups/invite", { id: z })).status()).toBe(
    404,
  );
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await a.goto("/messages");
  await a.getByText("Вера").click();
  await a.locator("[name=body]").fill("Привет соседям");
  await a.getByText("Отправить", { exact: true }).click();
  await b.goto("/messages");
  await b.getByText("Привет соседям").click();
  await b.locator("[name=body]").fill("Когда заезд?");
  await b.getByText("Отправить", { exact: true }).click();
  await expect(a.getByText("Когда заезд?")).toBeVisible({ timeout: 10000 });
  await a.getByText("Пригласить в группу").click();
  await a.waitForURL("**/group");
  await b.goto("/group");
  await b.getByText("Вступить").click();
  for (const p of [a, b])
    await expect(p.getByText(/90.000 ₽ в месяц/)).toBeVisible({
      timeout: 10000,
    });
  const g = await (await a.request.get("/api/v1/groups")).json();
  expect(g.districts).toEqual(["Невский"]);
  expect((await c.request.get("/api/v1/messages?id=" + g.id)).status()).toBe(
    404,
  );
  await ok(a.request, "agreement", { body: "Гости по выходным", version: 0 });
  await ok(b.request, "agreement/approve", { version: 1 });
  expect(
    (await post(c.request, "agreement/approve", { version: 1 })).status(),
  ).toBe(404);
  await ok(a.request, "groups/leave");
  expect(
    (await (await b.request.get("/api/v1/agreement")).json()).approvals,
  ).toHaveLength(0);
  expect((await a.request.get("/api/v1/messages?id=" + g.id)).status()).toBe(
    404,
  );
  expect((await (await b.request.get("/api/v1/groups")).json()).leader).toBe(y);
});
