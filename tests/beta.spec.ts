import { query, sql } from "../apps/api/db";
import { test, expect } from "./fixture";
import { user, ok, post } from "./helpers";
import { csvTemplate } from "../packages/contracts/import";
test("CSV rights, validation, dry-run, replay and owner revision", async ({
  page,
}) => {
  await user(page, "Собственник");
  const load = (csv: string, apply: boolean) =>
    ok(page.request, "listings/import", { csv, apply, rights: true });
  const mine = async () =>
    (await page.request.get("/api/v1/my/listings")).json();
  expect(
    (
      await post(page.request, "listings/import", {
        csv: csvTemplate,
        apply: true,
        rights: false,
      })
    ).status(),
  ).toBe(400);
  expect(
    (await load(csvTemplate.replace("55000", "-5"), false)).reports[0].error,
  ).toContain("rent");
  const multiline = csvTemplate.replace(
    "Две комнаты с мебелью",
    '"Комнаты; с ""мебелью""\nи окнами"',
  );
  expect((await load(multiline, false)).reports[0].error).toBe("");
  await load(csvTemplate, false);
  expect(await mine()).toHaveLength(0);
  await load(csvTemplate, true);
  await load(csvTemplate, true);
  expect(await mine()).toHaveLength(1);
  expect(await (await page.request.get("/api/v1/imports")).json()).toHaveLength(
    2,
  );
  await load(csvTemplate.replace("55000", "61000"), true);
  expect((await mine())[0]).toMatchObject({
    revision: 2,
    state: "На проверке",
    rent: 61000,
  });
});
test("chat replay, reply, ownership, archive and deletion", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage();
  const x = await user(a, "Маша"),
    y = await user(b, "Олег");
  await ok(a.request, "interests", { id: y, action: "like" });
  const { id } = await ok(b.request, "interests", { id: x, action: "like" });
  const msg = { id, body: "Когда?", nonce: crypto.randomUUID() };
  await ok(a.request, "messages/send", msg);
  await ok(a.request, "messages/send", msg);
  const history = async () =>
    (await (await b.request.get("/api/v1/messages?id=" + id)).json()).rows;
  const rows = await history();
  expect(rows).toHaveLength(1);
  const mid = rows[0].id;
  await ok(a.request, "draft", { id, body: "Приватный текст" });
  expect(
    (await (await b.request.get("/api/v1/draft?id=" + id)).json()).draft,
  ).toBe("");
  await ok(b.request, "messages/mark", { id, mid, icon: "👍" });
  await ok(b.request, "messages/mark", { id, mid });
  expect((await history())[0].reactions).toEqual([{ icon: "👍", mine: true }]);
  expect(
    (await (await b.request.get("/api/v1/messages?id=" + id)).json()).chat.mark
      .id,
  ).toBe(mid);
  expect(
    (
      await post(b.request, "messages/change", { id, mid, body: "Нет" })
    ).status(),
  ).toBe(404);
  await ok(a.request, "messages/change", { id, mid, body: "Сегодня?" });
  await ok(b.request, "messages/send", { id, reply: mid, body: "Да" });
  expect((await history())[1].quote).toBe("Сегодня?");
  await ok(a.request, "messages/change", { id, mid, body: null });
  expect((await history())[1].quote).toBe("Сообщение удалено");
  await ok(b.request, "conversations/options", {
    id,
    archived: true,
    muted: true,
  });
  expect(
    await (await b.request.get("/api/v1/conversations")).json(),
  ).toHaveLength(0);
  expect(
    await (await b.request.get("/api/v1/conversations?archive=1")).json(),
  ).toHaveLength(1);
});

test("group discovery requires unanimous consent and checks third member", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  const x = await user(a, "Олег"),
    y = await user(b, "Вера"),
    z = await user(c, "Ника");
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = await (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", { id: group.id, accept: true });
  await ok(a.request, "groups/recruit", { open: true });
  expect(
    (await post(a.request, "interests", { id: z, action: "like" })).status(),
  ).toBe(409);
  await ok(b.request, "groups/recruit", { open: true });
  expect(
    await (await c.request.get("/api/v1/people?scope=groups&id=" + x)).json(),
  ).toHaveLength(1);
  await ok(a.request, "interests", { id: z, action: "like" });
  const incoming = await (
    await c.request.get("/api/v1/people?scope=in")
  ).json();
  expect(incoming[0]).toMatchObject({ id: x, third: true });
  await ok(c.request, "interests", { id: x, action: "like" });
  await ok(a.request, "messages/send", { id: group.id, body: "До вступления" });
  await ok(a.request, "groups/invite", { id: z });
  expect(
    (
      await post(c.request, "groups/respond", { id: group.id, accept: true })
    ).status(),
  ).toBe(404);
  await ok(b.request, "groups/review", { id: z, approve: true });
  await ok(b.request, "groups/recruit", { open: false });
  await ok(b.request, "groups/recruit", { open: true });
  expect(
    (
      await post(c.request, "groups/respond", { id: group.id, accept: true })
    ).status(),
  ).toBe(404);
  await ok(a.request, "groups/invite", { id: z });
  await ok(b.request, "groups/review", { id: z, approve: true });
  const prior = (await (await a.request.get("/api/v1/periods")).json())[0];
  await ok(c.request, "groups/respond", { id: group.id, accept: true });
  expect(
    (await c.request.get("/api/v1/ledger?period=" + prior.id)).status(),
  ).toBe(404);
  const t = await (await c.request.get("/api/v1/groups")).json();
  expect(t.members.length).toBe(3);
  expect(t.recruiting).toEqual([]);
  expect(
    (await (await c.request.get("/api/v1/messages?id=" + group.id)).json())
      .rows,
  ).toEqual([]);
  expect(
    (await (await a.request.get("/api/v1/messages?id=" + group.id)).json())
      .rows,
  ).toHaveLength(1);
  await ok(a.request, "groups/leave");
  expect((await (await b.request.get("/api/v1/groups")).json()).leader).toBe(y);
  expect(
    (await (await a.request.get("/api/v1/periods")).json()).every(
      (p: { ended: string }) => p.ended,
    ),
  ).toBeTruthy();
});
test("person search alerts respect pause and deduplicate reactivation", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage();
  await user(a, "Олег");
  const { id } = await ok(a.request, "people/searches", {
    name: "Поиск",
    filters: { min: 89000, max: 89000 },
  });
  await ok(a.request, "searches/toggle", { id, name: "Поиск", enabled: false });
  await user(b, "Вера", { budget: 89000 });
  const notices = async () =>
    await (await a.request.get("/api/v1/notifications")).json();
  expect(await notices()).toHaveLength(0);
  await ok(a.request, "searches/toggle", { id, name: "Поиск", enabled: true });
  const { state, ...data } = await (
    await b.request.get("/api/v1/profile")
  ).json();
  for (let n = 0; n < 2; n++) await ok(b.request, "profile", { state, data });
  expect(await notices()).toHaveLength(1);
});

test("retention requires admin and counts mature cohorts and distinct returns", async ({
  page,
  browser,
}) => {
  const member = await browser.newPage();
  const uid = await user(member, "Участник");
  const path = "/api/v1/admin/retention";
  expect((await member.request.get(path)).status()).toBe(403);
  await user(page, "Аналитик", {}, "admin");
  const read = async () => {
    const res = await page.request.get(path);
    expect(res.status()).toBe(200);
    return res.json();
  };
  const stages = await (await page.request.get("/api/v1/admin/stages")).json();
  expect(
    stages.find((s: { stage: string }) => s.stage === "Регистрация").users,
  ).toBeGreaterThanOrEqual(2);
  expect((await member.request.get("/api/v1/admin/stages")).status()).toBe(403);
  const previous = await read();
  await query(
    sql`update activity set created=current_date-10 where uid=${uid} and action='Регистрация'`,
  );
  await query(
    sql`insert into activity(uid,action,created) values(${uid},'Вход',current_date-9),(${uid},'Анкета',current_date-9),(${uid},'Вход',current_date-3)`,
  );
  const current = await read();
  const value = (
    data: { days: { d: number; eligible: number; returned: number }[] },
    d: number,
  ) => data.days.find((x) => x.d === d) ?? { eligible: 0, returned: 0 };
  for (const d of [1, 7, 30]) {
    const before = value(previous, d),
      after = value(current, d);
    expect(after.eligible - before.eligible).toBe(d === 30 ? 0 : 1);
    expect(after.returned - before.returned).toBe(d === 30 ? 0 : 1);
  }
  expect(current.daily).toEqual(previous.daily);
});
