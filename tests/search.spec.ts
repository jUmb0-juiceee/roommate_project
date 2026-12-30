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
    const { id } = await ok(b.request, "listings", {
      ...listing,
      rent,
      details: { ...listing.details, washer: "Да", area: 40, regular: 500 },
    });
    await ok(b.request, "listings/action", { id, action: "На проверке" });
    await ok(c.request, "admin/listings", {
      id,
      revision: 1,
      action: "Опубликовано",
      reason: "Одобрено",
    });
    for (let i = 0; i < 2; i++) await ok(a.request, "listings/view", { id });
    expect(
      await (await b.request.get("/api/v1/listings/stats?id=" + id)).json(),
    ).toMatchObject({ views: 1, visitors: 1 });
    expect(
      (await a.request.get("/api/v1/listings/stats?id=" + id)).status(),
    ).toBe(404);
    const list = async (monthly: number) =>
      (
        await a.request.get(
          "/api/v1/listings?id=" +
            id +
            "&equipment=washer&areaMax=45&monthly=" +
            monthly,
        )
      ).json();
    expect(await list(rent)).toHaveLength(0);
    expect(await list(rent + 500)).toHaveLength(1);
    ids.push((await ok(a.request, "saved/add", { id })).id);
  }
  await ok(a.request, "saved/label", {
    id: ids[0],
    folder: "Дом",
    tags: "рядом",
    private_note: "важно",
  });
  expect(
    await (
      await a.request.get("/api/v1/saved?folder=" + encodeURIComponent("Дом"))
    ).json(),
  ).toHaveLength(1);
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

test("shared watch matches publication, pauses after leave and isolates track history", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage(),
    d = await browser.newPage();
  const x = await user(a, "Лена"),
    y = await user(b, "Вова");
  await user(c, "Автор");
  await user(d, "Проверка", {}, "moderator");
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = async () => (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", {
    id: (await group()).id,
    accept: true,
  });
  const w = await ok(a.request, "watches", {
    epoch: (await group()).epoch,
    title: "Двое",
    district: "Невский",
    maximum: 75000,
    kind: "Квартира",
  });
  const { id } = await ok(c.request, "listings", listing);
  await ok(c.request, "listings/action", { id, action: "На проверке" });
  await ok(d.request, "admin/listings", {
    id,
    revision: 1,
    action: "Опубликовано",
    reason: "Одобрено",
  });
  const watches = async () =>
    (await (await a.request.get("/api/v1/watches")).json())[0];
  expect((await watches()).hits[0].lid).toBe(id);
  expect(
    (
      await post(b.request, "watches/action", {
        id: w.id,
        version: 1,
        action: "Удалить",
      })
    ).status(),
  ).toBe(403);
  const s = await ok(a.request, "saved/add", { id, group: true });
  await ok(a.request, "stages", {
    id: s.id,
    version: 1,
    stage: "Изучается",
    responsible: y,
    deadline: "2099-01-01",
  });
  const url = "/api/v1/stages?id=" + s.id;
  expect((await (await b.request.get(url)).json())[0].stage).toContain(
    "Изучается",
  );
  expect(
    (
      await (
        await b.request.get(
          "/api/v1/saved?group=1&stage=" + encodeURIComponent("Изучается"),
        )
      ).json()
    )[0].responsible,
  ).toBe(y);
  await ok(b.request, "groups/leave");
  expect((await b.request.get(url)).status()).toBe(404);
  expect(await watches()).toMatchObject({
    paused: true,
    stale: true,
    hits: null,
  });
});
