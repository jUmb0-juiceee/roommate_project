import { test, expect } from "./fixture";
import { ok, post, password, user } from "./helpers";
test("settings, support and session invalidation", async ({
  browser,
  page: a,
}) => {
  const email = crypto.randomUUID() + "@user.test",
    b = await browser.newPage(),
    c = await browser.newPage();
  await ok(a.request, "auth/register", {
    email,
    password,
    name: "Марк",
    terms: "on",
    adult: "on",
  });
  await ok(b.request, "auth/login", { email, password });
  await user(c, "Антон", {}, "admin");
  expect(await (await b.request.get("/api/v1/sessions")).json()).toHaveLength(
    2,
  );
  expect(
    (
      await post(a.request, "auth/password", {
        current: password + "x",
        password,
      })
    ).status(),
  ).toBe(403);
  await ok(a.request, "auth/password", {
    current: password,
    password: password + "x",
  });
  expect((await b.request.get("/api/v1/auth/me")).status()).toBe(401);
  expect((await a.request.get("/api/v1/admin/analytics")).status()).toBe(403);
  const csv = await (
    await c.request.get("/api/v1/admin/analytics?csv=1")
  ).text();
  expect(csv).toContain("Регистрация");
  expect(csv).not.toContain(email);
  await ok(a.request, "preferences", { muted: ["Поиски", "Группа"] });
  expect(
    (await (await a.request.get("/api/v1/preferences")).json()).muted,
  ).toHaveLength(2);
  const f = await ok(a.request, "feedback", {
    body: "Подскажите, как изменить пароль?",
  });
  await ok(c.request, "admin/feedback", { id: f.id, body: "В настройках" });
  expect(
    (await (await a.request.get("/api/v1/feedback")).json())[0].response,
  ).toBe("В настройках");
  expect(
    (
      await post(c.request, "feedback/add", { id: f.id, body: "Чужое" })
    ).status(),
  ).toBe(404);
  await ok(a.request, "feedback/add", { id: f.id, body: "Спасибо" });
  await ok(c.request, "feedback/close", { id: f.id });
  expect(
    (await post(a.request, "feedback/add", { id: f.id, body: "Ещё" })).status(),
  ).toBe(404);
  expect(
    (await (await a.request.get("/api/v1/feedback")).json())[0].replies,
  ).toHaveLength(2);
  expect(
    (
      await post(a.request, "account/delete", { password, confirm: "УДАЛИТЬ" })
    ).status(),
  ).toBe(403);
  await ok(a.request, "account/delete", {
    password: password + "x",
    confirm: "УДАЛИТЬ",
  });
  expect((await a.request.get("/api/v1/auth/me")).status()).toBe(401);
  expect(
    (
      await post(a.request, "auth/login", { email, password: password + "x" })
    ).status(),
  ).toBe(401);
});
