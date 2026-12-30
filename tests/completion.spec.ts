import sharp from "sharp";
import { test, expect } from "./fixture";
import { ok, post, user, listing } from "./helpers";
test("partial reversals and concurrent cancellation conserve all confirmed transfers", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    x = await user(a, "Кира"),
    y = await user(b, "Макс");
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = async () => (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", {
    id: (await group()).id,
    accept: true,
  });
  const period = (await (await a.request.get("/api/v1/periods")).json())[0].id;
  const ledger = async () =>
    (await a.request.get("/api/v1/ledger?period=" + period)).json();
  const spend = async () =>
    ok(a.request, "workspace", {
      kind: "Расходы",
      owner: x,
      due: "2026-02-01",
      title: "Вода",
      epoch: (await group()).epoch,
      amount: 2000,
      nonce: crypto.randomUUID(),
    });
  const pay = async () =>
    (
      await ok(b.request, "repayment", {
        recipient: x,
        period,
        amount: 250,
        nonce: crypto.randomUUID(),
      })
    ).id;
  const confirm = (id: string) =>
    post(a.request, "repayment/respond", { action: "Получено", id });
  const cancel = (id: string) =>
    ok(a.request, "workspace/action", { id, version: 1, action: "Отменено" });
  const first = await spend(),
    payments = [await pay(), await pay()];
  expect((await Promise.all(payments.map(confirm))).every((x) => x.ok())).toBe(
    true,
  );
  await pay();
  await cancel(first.id);
  expect((await ledger()).transfers).toEqual([{ from: x, to: y, amount: 500 }]);
  const next = await spend();
  const p = await pay();
  await Promise.all([cancel(next.id), confirm(p)]);
  const result = await ledger();
  expect(
    result.payments.every((p: { state: string }) => p.state !== "Ожидает"),
  ).toBeTruthy();
  const n = result.payments.filter(
    (p: { state: string }) => p.state === "Получено",
  ).length;
  expect([2, 3]).toContain(n);
  expect(result.transfers).toEqual([{ from: x, to: y, amount: n * 250 }]);
  await ok(a.request, "groups/leave");
  await ok(b.request, "groups/archive");
  expect((await ledger()).transfers).toEqual(result.transfers);
});
test("same owner cannot confirm overlapping appointments on different listings concurrently", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    owner = await browser.newPage(),
    mod = await browser.newPage();
  await user(a, "Лина");
  await user(b, "Вера");
  await user(owner, "Автор");
  await user(mod, "Модератор", {}, "moderator");
  const slot = new Date(Date.now() + 86400000).toISOString();
  const confirmations = [];
  for (const p of [a, b]) {
    const { id } = await ok(owner.request, "listings", {
      ...listing,
      title: listing.title + confirmations.length,
    });
    await ok(owner.request, "listings/action", { id, action: "На проверке" });
    await ok(mod.request, "admin/listings", {
      id,
      revision: 1,
      action: "Опубликовано",
      reason: "Проверено",
    });
    const r = await ok(p.request, "applications", {
      id,
      revision: 1,
      group: false,
      intro: "Жилец",
      date: "2030-01-02",
      body: "Хочу посмотреть",
      slots: "Днём",
    });
    for (const [i, action] of ["Обсудить", "Предложить время"].entries())
      await ok(owner.request, "applications/action", {
        id: r.id,
        version: i + 1,
        action,
        slot,
      });
    confirmations.push(() =>
      post(p.request, "applications/action", {
        id: r.id,
        version: 3,
        action: "Подтвердить",
      }),
    );
  }
  expect(
    (await Promise.all(confirmations.map((f) => f())))
      .map((x) => x.status())
      .sort(),
  ).toEqual([200, 409]);
});

test("one-use link, revocation, departure, replacement and re-entry isolate periods", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  const x = await user(a, "Кира"),
    y = await user(b, "Ася"),
    z = await user(c, "Лена");
  const group = async () => (await a.request.get("/api/v1/groups")).json();
  await ok(a.request, "groups");
  const { id, epoch } = await group();
  const create = () => ok(a.request, "join/link", { epoch });
  const revoked = await create();
  const link = async () => (await a.request.get("/api/v1/join/link")).json();
  await ok(a.request, "join/revoke", { id: (await link()).id });
  expect((await post(b.request, "join/claim", revoked)).status()).toBe(404);
  const issued = await create();
  const race = await Promise.all(
    [b, c].map((p) => post(p.request, "join/claim", issued)),
  );
  expect(race.filter((r) => r.ok())).toHaveLength(1);
  const [winner, other, uid, candidate] = race[0].ok()
    ? ([b, c, y, z] as const)
    : ([c, b, z, y] as const);
  const enter = { id, accept: true };
  expect((await post(winner.request, "groups/respond", enter)).ok()).toBe(
    false,
  );
  await ok(a.request, "groups/review", { id: uid, approve: true });
  await ok(winner.request, "groups/respond", enter);
  await ok(a.request, "groups/recruit", { open: true });
  await ok(winner.request, "groups/recruit", { open: true });
  const third = await ok(a.request, "join/link", {
    epoch: (await group()).epoch,
  });
  await ok(winner.request, "groups/recruit", { open: false });
  expect((await post(other.request, "join/claim", third)).status()).toBe(404);
  await ok(winner.request, "groups/departure", { date: "2099-12-01" });
  const v = await ok(winner.request, "vacancies", {
    kind: "Место",
    budget: 39000,
  });
  const act = (action: string) => ({ id: v.id, action });
  await ok(a.request, "vacancies/action", act("Согласен"));
  await ok(other.request, "vacancies/action", act("Откликнуться"));
  const invite = { ...act("Пригласить"), candidate };
  expect((await post(a.request, "vacancies/action", invite)).ok()).toBe(false);
  await ok(winner.request, "groups/leave");
  const alone = (await (await a.request.get("/api/v1/periods")).json())[0];
  await ok(a.request, "vacancies/action", invite);
  await ok(other.request, "groups/respond", enter);
  expect((await group()).members).toHaveLength(2);
  await ok(other.request, "groups/leave");
  const returning = await ok(a.request, "join/link", {
    epoch: (await group()).epoch,
  });
  await ok(winner.request, "join/claim", returning);
  await ok(a.request, "groups/review", { id: uid, approve: true });
  await ok(winner.request, "groups/respond", enter);
  expect(
    (await winner.request.get("/api/v1/ledger?period=" + alone.id)).status(),
  ).toBe(404);
  expect((await group()).leader).toBe(x);
});

import { query, sql } from "../apps/api/db";
test("sync changes beyond latest page and revoke access", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    x = await user(a, "Кира"),
    y = await user(b, "Макс");
  await ok(a.request, "interests", { id: y, action: "like" });
  const { id } = await ok(b.request, "interests", { id: x, action: "like" });
  const [row] = await query(
    sql`insert into message(cid,uid,body) select ${id},${x},'Запись '||n::text from generate_series(1,45) n returning id`,
  );
  const mid = row.id,
    path = "/api/v1/messages?id=" + id;
  const { revision } = await (await b.request.get(path)).json();
  if (!process.env.API_ONLY) {
    await b.goto("/messages?id=" + id);
    await b.getByRole("button", { name: "Ранее" }).click();
    await expect(b.getByText("Запись 1", { exact: true })).toBeVisible();
  }
  await ok(a.request, "messages/change", { id, mid, body: "Исправление" });
  const changes = async (s: number) =>
    (await b.request.get(path + "&since=" + s)).json();
  const update = await changes(revision);
  expect(update.rows[0].body).toBe("Исправление");
  if (!process.env.API_ONLY)
    await expect(b.getByText("Исправление", { exact: true })).toBeVisible({
      timeout: 12000,
    });
  await ok(b.request, "messages/mark", { id, mid, icon: "👍" });
  expect((await changes(update.revision)).rows[0].reactions[0].mine).toBe(true);
  await ok(a.request, "messages/change", { id, mid, body: null });
  expect((await changes(revision)).rows[0].removed).toBe(true);
  if (!process.env.API_ONLY)
    await expect(b.getByText("Сообщение удалено", { exact: true })).toBeVisible(
      { timeout: 12000 },
    );
  await ok(b.request, "block", { id: x });
  expect((await b.request.get(path)).ok()).toBe(false);
  await b.close();
});

test("series snapshots, independent payer and departure totals", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    x = await user(a, "Кира"),
    y = await user(b, "Макс");
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = await (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", { id: group.id, accept: true });
  const period = (await (await a.request.get("/api/v1/periods")).json())[0].id;
  const { id } = await ok(a.request, "routines", {
    period,
    kind: "Расходы",
    title: "Свет",
    category: "Прочее",
    begins: "2090-01-01",
    frequency: "Месяц",
    amount: 0,
    people: [x],
    payer: y,
    method: "Веса",
    weights: [2],
    nonce: crypto.randomUUID(),
  });
  const edit = {
    id,
    version: 1,
    next: "2090-02-01",
    payer: x,
    people: [x, y],
    method: "Проценты",
    weights: [4000, 6000],
    amount: 100,
  };
  expect((await post(b.request, "routines/revise", edit)).ok()).toBe(false);
  await ok(a.request, "routines/revise", edit);
  const [o] = await (
    await b.request.get("/api/v1/occurrences?id=" + id)
  ).json();
  expect(o.owner).toBe(y);
  const pay = { id: o.id, version: 1, action: "Выполнено", amount: 999 };
  expect((await post(a.request, "occurrence", pay)).ok()).toBe(false);
  await ok(b.request, "occurrence", pay);
  expect((await post(b.request, "occurrence", pay)).ok()).toBe(false);
  const ledger = await (
    await a.request.get("/api/v1/ledger?period=" + period)
  ).json();
  expect(ledger.transfers).toEqual([{ from: x, to: y, amount: 999 }]);
  await ok(a.request, "routines/pause", { id, paused: true, end: true });
  const [paid] = await (
    await b.request.get("/api/v1/occurrences?id=" + id)
  ).json();
  const image = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  const upload = async () =>
    ok(b.request, "media/upload", {
      purpose: "private",
      data: "data:image/png;base64," + image.toString("base64"),
    });
  const photo = await upload(),
    path = "/api/v1/media?id=" + photo.id;
  const receipt = { id: photo.id, target: paid.item, receipt: true };
  expect((await post(a.request, "media/link", receipt)).ok()).toBe(false);
  await ok(b.request, "media/link", receipt);
  expect((await a.request.get(path)).headers()["content-type"]).toContain(
    "image/webp",
  );
  const other = await browser.newPage();
  await user(other, "Саша");
  expect((await other.request.get(path)).ok()).toBe(false);
  await other.close();
  await ok(b.request, "media/link", { ...receipt, remove: true });
  expect((await a.request.get(path)).ok()).toBe(false);
  const ext = await ok(b.request, "bookmarks", {
    title: "Дом",
    price: 43000,
    url: "https://example.org/a",
  });
  await ok(b.request, "media/link", {
    id: photo.id,
    target: ext.id,
    receipt: false,
  });
  expect((await b.request.get(path)).ok()).toBe(true);
  expect((await a.request.get(path)).ok()).toBe(false);
  const bond = await ok(a.request, "bond", {
    period,
    contributions: { [x]: 200, [y]: 100 },
  });
  const act = (action: string, amount?: number, event?: string) => ({
    id: bond.id,
    action,
    amount,
    event,
  });
  const status = async () =>
    (await a.request.get("/api/v1/settlement?period=" + period)).json();
  await ok(a.request, "bond/action", act("Внесено"));
  expect((await post(a.request, "bond/action", act("Возврат", 90))).ok()).toBe(
    false,
  );
  await ok(b.request, "bond/action", act("Внесено"));
  await ok(a.request, "bond/action", act("Возврат", 90));
  const pending = await status();
  const vote = act("Принято", undefined, pending.history[0].id);
  expect((await post(a.request, "bond/action", vote)).ok()).toBe(false);
  await ok(b.request, "bond/action", vote);
  expect(
    (await status()).bond.remaining.sort((a: number, b: number) => a - b),
  ).toEqual([70, 140]);
  for (const data of [act("Удержание", 10), act("Возврат", 211)])
    expect((await post(b.request, "bond/action", data)).ok()).toBe(false);
  await ok(a.request, "bond/action", {
    ...act("Удержание", 210),
    reason: "Ремонт",
  });
  await ok(
    b.request,
    "bond/action",
    act("Принято", undefined, (await status()).history[0].id),
  );
  const result = await status();
  await ok(a.request, "settlement/check", {
    period,
    task: "Передать ключи",
    done: true,
  });
  expect((await status()).checklist).toEqual(["Передать ключи"]);
  expect(
    (await (await b.request.get("/api/v1/settlement?period=" + period)).json())
      .checklist,
  ).toEqual([]);
  expect(result.bond.remaining).toEqual([0, 0]);
  expect(result.transfers).toEqual(ledger.transfers);

  await b.close();
});
