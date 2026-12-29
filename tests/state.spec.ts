import { test, expect } from "./fixture";
import { listing, user, post, ok } from "./helpers";
import { query, sql } from "../apps/api/db";
test("availability, participant consent, declined and withdrawn requests", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    owner = await browser.newPage(),
    m = await browser.newPage();
  const x = await user(a, "Олег"),
    y = await user(b, "Вера");
  await user(owner, "Автор");
  await user(m, "Модератор", {}, "moderator");
  const { id } = await ok(owner.request, "listings", listing);
  const apply = {
    id,
    revision: 1,
    group: false,
    intro: "Олег",
    date: "2030-01-02",
    body: "Могу прийти",
    slots: "Вечера",
  };
  const moderate = (revision: number) =>
    ok(m.request, "admin/listings", {
      id,
      revision,
      action: "Опубликовано",
      reason: "Одобрено",
    });
  expect((await post(a.request, "applications", apply)).status()).toBe(409);
  await ok(owner.request, "listings/action", { id, action: "На проверке" });
  await moderate(1);
  await query(
    sql`update listing set expires=now()-interval '1 day' where id=${id}`,
  );
  expect((await post(a.request, "applications", apply)).status()).toBe(409);
  await ok(owner.request, "listings/action", { id, action: "Продлить" });
  const first = await ok(a.request, "applications", apply);
  const action = { id: first.id, version: 1, action: "Обсудить" };
  expect((await post(a.request, "applications/action", action)).status()).toBe(
    409,
  );
  expect((await post(m.request, "applications/action", action)).status()).toBe(
    404,
  );
  expect(
    (
      await post(owner.request, "applications/action", {
        ...action,
        action: "Заселились",
      })
    ).status(),
  ).toBe(409);
  await ok(owner.request, "applications/action", {
    ...action,
    action: "Отклонить",
  });
  expect(
    (await post(owner.request, "applications/action", action)).status(),
  ).toBe(409);
  const second = await ok(a.request, "applications", apply);
  await ok(a.request, "applications/action", {
    id: second.id,
    action: "Отозвать",
    version: 1,
  });
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = await (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", { id: group.id, accept: true });
  const third = await ok(a.request, "applications", { ...apply, group: true });
  await ok(owner.request, "listings", {
    ...listing,
    id,
    revision: 1,
    rent: 69000,
  });
  expect(
    (
      await post(b.request, "applications/action", {
        id: third.id,
        version: 1,
        action: "Согласовать",
      })
    ).status(),
  ).toBe(409);
  await moderate(2);
  const last = await ok(a.request, "applications", {
    ...apply,
    revision: 2,
    group: true,
  });
  await ok(b.request, "groups/leave");
  const path = "/api/v1/applications?id=" + last.id;
  expect((await (await a.request.get(path)).json())[0].state).toBe(
    "Остановлена",
  );
  expect(await (await b.request.get(path)).json()).toEqual([]);
  expect(await (await owner.request.get(path)).json()).toEqual([]);
});
