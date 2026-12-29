import { test, expect } from "./fixture";
import sharp from "sharp";
import { user, ok, post, persona, password, guard } from "./helpers";
test("A · wizard, persistence, filter and hard exclusion", async ({
  browser,
  page: p,
}) => {
  guard();
  const q = await browser.newPage(),
    name = "Ника" + Date.now(),
    bad = "Конфликт" + Date.now();
  await user(q, name, { budget: 65432 });
  await user(q, bad, { budget: 65432, pet: "Да" });
  await p.goto("/register");
  for (const [k, v] of Object.entries({
    email: crypto.randomUUID() + "@user.test",
    password,
    name: "Тест",
  }))
    await p.locator("[name=" + k + "]").fill(v);
  await p.locator("[name=terms]").check();
  await p.locator("[name=adult]").check();
  await p.getByText("Создать аккаунт").click();
  for (let n = 0; n < 3; n++) {
    await p.getByText("Шаг " + (n + 1) + " из 3", { exact: false }).waitFor();
    for (const [k, v] of Object.entries(persona)) {
      const el = p.locator("form [name=" + k + "]");
      if (!(await el.count())) continue;
      if (await el.evaluate((e) => e.tagName === "SELECT"))
        await el.selectOption(String(v));
      else await el.fill(String(v));
    }
    await p
      .getByRole("button", {
        name: n === 2 ? "Активировать" : "Далее",
        exact: true,
      })
      .click();
  }
  await p.waitForURL("**/people");
  await p.getByText("Фильтры и сортировка").click();
  for (const k of ["min", "max"])
    await p.locator("[name=" + k + "]").fill("65432");
  await p.getByText("Применить").click();
  await p.waitForURL("**/people?*");
  await p.reload();
  await expect(p.getByText(name)).toBeVisible();
  await expect(p.getByText(bad)).toHaveCount(0);
  await p
    .locator("article")
    .filter({ hasText: name })
    .getByText("Открыть анкету")
    .click();
  await q.close();
});
test("Concurrent match, private chat and closure", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  const x = await user(a, "Олег"),
    y = await user(b, "Вера");
  await user(c, "Лена");
  const like = (p: typeof a, id: string) =>
    ok(p.request, "interests", { id, action: "like" });
  await Promise.all([like(a, y), like(b, x)]);
  const { id } = await like(a, y);
  expect(id).toBeTruthy();
  expect(
    (await (await a.request.get("/api/v1/conversations")).json()).length,
  ).toBe(1);
  const image = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  const asset = await ok(a.request, "media/upload", {
    purpose: "chat",
    data: "data:image/png;base64," + image.toString("base64"),
  });
  await ok(a.request, "messages/send", {
    id,
    body: "Здравствуйте",
    attachment: asset.id,
  });
  expect(
    (await b.request.get("/api/v1/media?id=" + asset.id)).headers()[
      "content-type"
    ],
  ).toContain("image/webp");
  expect((await c.request.get("/api/v1/media?id=" + asset.id)).status()).toBe(
    404,
  );
  expect((await c.request.get("/api/v1/messages?id=" + id)).status()).toBe(404);
  await ok(b.request, "matches/end", { id });
  expect(
    (await post(a.request, "messages/send", { id, body: "тест" })).status(),
  ).toBe(409);
  await ok(b.request, "block", { id: x });
  expect(
    (await post(a.request, "interests", { id: y, action: "like" })).status(),
  ).toBe(403);
});
