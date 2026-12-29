import { test, expect } from "./fixture";
import { user, ok, post, listing } from "./helpers";
test("private comparison and saved listing alerts", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  await user(a, "Олег");
  await user(b, "Автор");
  await user(c, "Ольга", {}, "moderator");
  await ok(a.request, "searches", {
    name: "Квартира",
    filters: { kind: "Квартира", min: 60000, district: "Невский" },
  });
  await ok(a.request, "searches", {
    name: "Комната",
    filters: { kind: "Комната" },
  });
  const ids = [];
  for (const rent of [60000, 70000]) {
    const { id } = await ok(b.request, "listings", { ...listing, rent });
    await ok(b.request, "listings/action", { id, action: "На проверке" });
    await ok(c.request, "admin/listings", {
      id,
      revision: 1,
      action: "Опубликовано",
      reason: "Одобрено",
    });
    ids.push((await ok(a.request, "saved/add", { id })).id);
  }
  const path = "/api/v1/compare?ids=" + ids.join(",");
  expect((await b.request.get(path)).status()).toBe(404);
  expect(
    (await (await a.request.get(path)).json()).map(
      (x: { rent: number }) => x.rent,
    ),
  ).toEqual([60000, 70000]);
  expect(
    await (await a.request.get("/api/v1/notifications")).json(),
  ).toHaveLength(2);
  expect(
    (
      await post(a.request, "searches", {
        name: "Приватный",
        filters: { group: "Да" },
      })
    ).status(),
  ).toBe(400);
});
