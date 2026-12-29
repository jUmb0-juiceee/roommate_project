import { test, expect } from "./fixture";
import { user, ok, post } from "./helpers";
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
test("D · publication, permissions, reports, audit, revision", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  await user(a, "Автор");
  await user(b, "Модератор", {}, "moderator");
  await user(c, "Админ", {}, "admin");
  const { id } = await ok(a.request, "listings", listing);
  await ok(a.request, "listings/action", { id, action: "На проверке" });
  await b.goto("/admin");
  const item = b.locator("article").filter({ hasText: listing.title });
  await item.locator("[name=action]").selectOption("Опубликовано");
  await item.locator("[name=reason]").fill("Проверено");
  await item.getByText("Применить решение").click();
  await expect(item).toHaveCount(0);
  const d = await browser.newPage();
  await user(d, "Арендатор");
  await d.goto("/housing?id=" + id);
  await expect(d.getByText(listing.title)).toBeVisible();
  expect(
    (
      await post(d.request, "listings", { ...listing, id, revision: 1 })
    ).status(),
  ).toBe(404);
  expect(
    (
      await post(d.request, "media/upload", {
        data: "data:image/png;base64,AAAA",
      })
    ).status(),
  ).toBe(422);
  await d.getByText("Пожаловаться").click();
  await d.locator("[name=reason]").selectOption("Спам");
  await d.getByText("Отправить жалобу").click();
  await expect(d.getByRole("status")).toContainText("Готово");
  await b.goto("/admin?tab=reports");
  const report = b.locator("article").filter({ hasText: id });
  await report.locator("[name=action]").selectOption("Решена");
  await report.locator("[name=reason]").fill("Решено " + id);
  await report.getByText("Подтвердить").click();
  await expect(report).toHaveCount(0);
  await c.goto("/admin?tab=audit");
  await expect(
    c.getByText("Решено " + id, { exact: true }).first(),
  ).toBeVisible();
  await ok(a.request, "listings", { ...listing, id, revision: 1, rent: 62000 });
  expect(
    await (await d.request.get("/api/v1/listings?id=" + id)).json(),
  ).toEqual([]);
  expect(
    (
      await post(a.request, "bookmarks", {
        url: "javascript:alert(1)",
        price: 3,
        title: "Test",
        note: "",
      })
    ).status(),
  ).toBe(400);
});
