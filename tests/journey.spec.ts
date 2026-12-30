import { query, sql } from "../apps/api/db";
import { test, expect, Page } from "./fixture";
import { user, ok, post, listing } from "./helpers";
test("C · shortlist, approvals, visit, result and manual link", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage(),
    m = await browser.newPage();
  const x = await user(a, "Олег"),
    y = await user(b, "Вера");
  await user(c, "Автор");
  await user(m, "Модератор", {}, "moderator");
  const { id } = await ok(c.request, "listings", listing);
  await ok(c.request, "listings/action", { id, action: "На проверке" });
  await ok(m.request, "admin/listings", {
    id,
    revision: 1,
    action: "Опубликовано",
    reason: "Полно",
  });
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = await (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", { id: group.id, accept: true });
  const item = await ok(a.request, "saved/add", { id, group: true });
  const vote = { id: item.id, revision: 1, choice: "За", note: "Подходит" };
  const g = await (await a.request.get("/api/v1/groups")).json();
  const narrow = async (max: number) => {
    const revision = (await (await a.request.get("/api/v1/groups")).json())
      .revision;
    await ok(a.request, "groups/limits", { revision, max, district: "" });
    await ok(b.request, "groups/agree", {
      revision: revision + 1,
      approve: true,
    });
  };
  expect(g.members).toHaveLength(2);
  await narrow(50000);
  for (const url of ["saved?group=1", "compare?group=1&ids=" + item.id]) {
    const [row] = await (await a.request.get("/api/v1/" + url)).json();
    expect((row.listing ?? row).costs[1].conflicts).toContain(
      "Выше согласованного лимита группы",
    );
  }
  expect(
    (
      await post(a.request, "applications", {
        id,
        revision: 1,
        group: true,
        date: "2030-01-02",
        intro: "Двое",
        body: "Просмотр",
        slots: "Днём",
      })
    ).status(),
  ).toBe(409);
  await narrow(70000);
  const allocation = {
    id: item.id,
    version: 0,
    revision: 1,
    extras: { [x]: 0, [y]: 0 },
    shares: { [x]: 3200000, [y]: 2800000 },
  };
  expect(
    (
      await post(a.request, "allocation", {
        ...allocation,
        shares: { [x]: 1, [y]: 2 },
      })
    ).status(),
  ).toBe(409);
  await ok(a.request, "allocation", allocation);
  for (const p of [a, b])
    await ok(p.request, "allocation/approve", { id: item.id, version: 1 });
  expect(
    (await (await a.request.get("/api/v1/allocation?id=" + item.id)).json())
      .proposal.approvals.length,
  ).toBe(2);
  await ok(a.request, "vote", vote);
  await ok(b.request, "vote", vote);
  expect((await post(c.request, "vote", vote)).status()).toBe(404);
  await a.goto("/group");
  await expect(a.getByText(/Вера · За/)).toBeVisible();
  await a.getByText("Подать заявку").click();
  const fields = {
    date: "2030-01-02",
    intro: "Нас двое",
    body: "Хотим посмотреть",
    slots: "Вечером",
  };
  for (const [k, v] of Object.entries(fields))
    await a
      .locator("form")
      .filter({ hasText: "На согласование группы" })
      .locator("[name=" + k + "]")
      .fill(v);
  await a.getByText("На согласование группы").click();
  await a.waitForURL("**/applications", { timeout: 10000 });
  const data = { ...fields, id, revision: 1, group: true };
  expect((await post(b.request, "applications", data)).status()).toBe(409);
  expect(
    (await post(c.request, "applications", { ...data, group: false })).status(),
  ).toBe(403);
  expect(await (await c.request.get("/api/v1/applications")).json()).toEqual(
    [],
  );
  await ok(b.request, "allocation/revoke", { id: item.id, version: 1 });
  const stopped = await (await a.request.get("/api/v1/applications")).json();
  expect(stopped[0]).toMatchObject({ done: true, state: "Остановлена" });
  await ok(b.request, "allocation/approve", { id: item.id, version: 1 });
  await ok(a.request, "applications", data);
  const current = async (p: Page) =>
    (await (await p.request.get("/api/v1/applications")).json())[0];
  const click = async (p: Page, action: string) => {
    await p.goto("/applications");
    const btn = p.getByRole("button", { name: action, exact: true });
    const res = p.waitForResponse(
      (r) => r.url().endsWith("applications/action"),
      { timeout: 10000 },
    );
    await btn.click({ timeout: 8000 });
    expect((await res).status()).toBe(200);
  };
  await click(b, "Согласовать");
  await click(c, "Обсудить");
  const r = await current(c);
  expect(r.details.split.agreed).toBe(true);
  expect(r.details.split.shares).toEqual([3200000, 2800000]);
  const action = { id: r.id, version: r.version, action: "Предложить время" };
  expect(
    (
      await post(c.request, "applications/action", {
        ...action,
        slot: "2000-01-01T00:00:00Z",
      })
    ).status(),
  ).toBe(409);
  await ok(c.request, "applications/action", {
    ...action,
    slot: new Date(Date.now() + 3600000).toISOString(),
  });
  await click(a, "Перенести");
  const options = [1, 3].map((h) =>
    new Date(Date.now() + h * 3600000).toISOString(),
  );
  await ok(c.request, "applications/action", {
    ...action,
    version: (await current(c)).version,
    slot: options[0],
    choices: [options[1]],
  });
  const choose = async (p: typeof a, choices: string[]) =>
    ok(p.request, "applications/action", {
      id: r.id,
      version: (await current(p)).version,
      action: "Подтвердить",
      choices,
    });
  await choose(a, [options[0]]);
  await choose(b, [options[1]]);
  expect((await current(c)).state).toBe("Предложено время");
  await choose(a, options);
  expect((await current(c)).slot).toBe(options[1]);
  expect((await current(c)).state).toBe("Просмотр подтверждён");
  expect(
    await (await a.request.get("/api/v1/calendar?id=" + r.id)).text(),
  ).toContain("BEGIN:VEVENT");
  expect((await m.request.get("/api/v1/calendar?id=" + r.id)).status()).toBe(
    404,
  );
  const future = await current(a);
  expect(
    (
      await post(a.request, "applications/action", {
        id: r.id,
        version: future.version,
        action: "Посмотрели",
      })
    ).status(),
  ).toBe(409);
  await ok(a.request, "applications/check", {
    id: r.id,
    slot: future.slot,
    item: 1,
    checked: true,
  });
  expect((await current(a)).checks).toEqual([1]);
  expect((await current(b)).checks).toEqual([]);
  await query(
    sql`update request set slot=now()-interval '1 minute' where id=${r.id}`,
  );
  for (const action of ["Посмотрели", "Заселились"])
    for (const p of [c, b, a]) {
      const r = await current(p);
      await ok(p.request, "applications/action", {
        id: r.id,
        version: r.version,
        action,
      });
    }
  expect((await current(c)).state).toBe("Заселились");
  expect((await current(b)).events.length).toBe(15);
  const link = await ok(a.request, "bookmarks", {
    url: "https://example.org/h",
    price: 45000,
    title: "Ссылка",
    note: "",
  });
  await ok(a.request, "tracking", { id: link.id, action: "Связались" });
  expect(await (await b.request.get("/api/v1/saved")).json()).toEqual([]);
  expect(
    (await (await a.request.get("/api/v1/saved")).json())[0].tracking,
  ).toBe("Связались");
});
