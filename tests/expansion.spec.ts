import { generate } from "../apps/api/routines";
import { atomic, query, sql } from "../apps/api/db";
import { test, expect } from "./fixture";
import { user, ok, post } from "./helpers";
test("hidden details, private candidate notes, mutual answers and meeting access", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  const x = await user(a, "Катя"),
    y = await user(b, "Витя", {
      interests: "Шахматы",
      work: "Секрет",
      hidden: ["work"],
    });
  await user(c, "Третий");
  const get = async (p: typeof a, path: string) =>
    (await p.request.get("/api/v1/" + path)).json();
  await ok(a.request, "people/save", { id: y, note: "Личное" });
  const [card] = await get(a, "people?scope=saved&hobby=шах");
  expect(card.note).toBe("Личное");
  expect(card.extras).toEqual({ interests: "Шахматы" });
  expect(JSON.stringify(await get(c, "people?id=" + y))).not.toContain(
    "Личное",
  );
  await ok(a.request, "interests", { id: y, action: "like" });
  const { id } = await ok(b.request, "interests", { id: x, action: "like" });
  const answers = ["Да", "Да", "Нет", "Обсудим"];
  await ok(a.request, "intro", { id, answers });
  expect((await get(b, "intro?id=" + id)).peer).toBeUndefined();
  await ok(b.request, "intro", { id, answers });
  expect((await get(a, "intro?id=" + id)).peer).toEqual(answers);
  await ok(a.request, "intro", { id, answers: null });
  expect((await get(b, "intro?id=" + id)).peer).toBeUndefined();
  expect((await c.request.get("/api/v1/intro?id=" + id)).status()).toBe(404);
  await ok(a.request, "meeting", {
    id,
    version: 0,
    state: "Предложено",
    kind: "В чате",
    slot: new Date(Date.now() + 7200000).toISOString(),
  });
  const confirm = { id, version: 1, state: "Подтверждено" };
  expect((await post(a.request, "meeting", confirm)).status()).toBe(409);
  await ok(b.request, "meeting", confirm);
  expect((await post(b.request, "meeting", confirm)).status()).toBe(409);
  const path = "/api/v1/meeting/calendar?id=" + id;
  expect(await (await a.request.get(path)).text()).toContain("BEGIN:VEVENT");
  await ok(a.request, "block", { id: y });
  expect((await b.request.get(path)).status()).toBe(404);
});

test("team workspace isolates plans, hides ballots and balances exact cents", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage();
  const x = await user(a, "Катя"),
    y = await user(b, "Витя"),
    z = await user(c, "Третий");
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = async () => (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", {
    id: (await group()).id,
    accept: true,
  });
  const { epoch } = await group();
  const add = (kind: string) => ({
    epoch,
    nonce: crypto.randomUUID(),
    title: "Тест",
    kind,
  });
  const list = async (kind: string) =>
    (
      await b.request.get("/api/v1/workspace?kind=" + encodeURIComponent(kind))
    ).json();
  const poll = await ok(a.request, "workspace", {
    ...add("Голосования"),
    secret: true,
    options: ["Да", "Нет"],
  });
  const action = { id: poll.id, version: 1, action: "Голос", value: "Нет" };
  await ok(a.request, "workspace/action", action);
  expect((await list("Голосования"))[0].votes).toEqual([]);
  await ok(b.request, "workspace/action", { ...action, value: "Да" });
  await ok(a.request, "workspace/action", {
    id: poll.id,
    action: "Завершено",
    version: 1,
  });
  expect((await list("Голосования"))[0].votes).toHaveLength(2);
  expect((await post(b.request, "workspace/action", action)).status()).toBe(
    409,
  );
  const expense = {
    ...add("Расходы"),
    amount: 10001,
    owner: x,
    due: "2026-03-01",
  };
  expect(
    (
      await post(a.request, "workspace", { ...expense, participants: [z] })
    ).status(),
  ).toBe(409);
  const r = await ok(a.request, "workspace", expense);
  expect(await ok(a.request, "workspace", expense)).toEqual(r);
  const balance = async () => (await a.request.get("/api/v1/balance")).json();
  expect((await balance()).transfers).toEqual([
    { from: y, to: x, amount: 5000 },
  ]);
  await ok(b.request, "workspace/action", {
    id: r.id,
    version: 1,
    action: "Спорный",
  });
  expect((await balance()).transfers).toEqual([]);
  const buy = await ok(a.request, "workspace", {
    ...add("Покупки"),
    amount: 3200,
  });
  const plan = async () =>
    await (await a.request.get("/api/v1/plan/summary")).json();
  expect(await plan()).toContainEqual(
    expect.objectContaining({ kind: "Покупки", planned: 3200 }),
  );
  const purchase = { id: buy.id, action: "Куплено", version: 1 };
  const results = await Promise.all(
    [a, b].map((p) => post(p.request, "workspace/action", purchase)),
  );
  expect(results.filter((x) => x.ok())).toHaveLength(1);
  expect((await balance()).transfers[0].amount).toBe(1600);
  expect(await plan()).toContainEqual(
    expect.objectContaining({ kind: "Покупки", planned: 0, finished: 1 }),
  );
  const task = await ok(a.request, "workspace", {
    ...add("Переезд"),
    owner: y,
    due: "2099-01-01",
  });
  expect(await (await b.request.get("/api/v1/agenda")).json()).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: task.id })]),
  );
  const periods = async (p: typeof a) =>
    (await p.request.get("/api/v1/periods")).json();
  const [period, solo] = await periods(a);
  const month = new Date().toISOString().slice(0, 7);
  const limit = {
    month,
    period: period.id,
    personal: true,
    amount: 3000,
    category: "Все",
  };
  await ok(a.request, "budget", limit);
  expect(
    (await post(b.request, "budget", { ...limit, personal: false })).status(),
  ).toBe(403);
  const budgetUrl = "/api/v1/budget?period=" + period.id + "&month=" + month;
  expect((await (await a.request.get(budgetUrl)).json()).limits).toHaveLength(
    1,
  );
  const report = await (await b.request.get(budgetUrl)).json();
  expect(report.limits).toHaveLength(0);
  expect(report.actual[0].mine).toBe(1600);
  const fridge = await ok(a.request, "workspace", add("Инвентарь"));
  await ok(b.request, "workspace/action", {
    id: fridge.id,
    version: 1,
    action: "Ремонт",
  });
  expect((await list("Инвентарь"))[0].state).toBe("Ремонт");

  expect(await periods(b)).toHaveLength(1);
  expect(
    (
      await b.request.get("/api/v1/journal?period=" + solo.id + "&archive=1")
    ).status(),
  ).toBe(404);
  const url = "/api/v1/ledger?period=" + period.id;
  expect((await c.request.get(url)).status()).toBe(404);
  const transfer = (await balance()).transfers[0];
  const sender = transfer.from === x ? a : b,
    recipient = sender === a ? b : a;
  const pay = {
    period: period.id,
    nonce: crypto.randomUUID(),
    recipient: transfer.to,
    amount: 600,
  };
  const receipt = await ok(sender.request, "repayment", pay);
  expect((await ok(sender.request, "repayment", pay)).id).toBe(receipt.id);
  expect((await balance()).transfers[0].amount).toBe(1600);
  const confirm = { id: receipt.id, action: "Получено" };
  expect(
    (await post(sender.request, "repayment/respond", confirm)).status(),
  ).toBe(403);
  const createRoutine = async (kind: string) =>
    ok(a.request, "routines", {
      period: period.id,
      kind,
      title: "Интернет",
      people: [x, y],
      category: "Интернет",
      amount: 100,
      begins: "2099-01-31",
      frequency: "Месяц",
      nonce: crypto.randomUUID(),
    });
  const schedule = await createRoutine("Расходы"),
    duty = await createRoutine("Обязанности");
  const due = async (id: string) =>
    (await (await a.request.get("/api/v1/occurrences?id=" + id)).json())[0];
  const bill = await due(schedule.id),
    chore = await due(duty.id);
  await atomic(async () => {
    await generate(schedule.id);
    await query(
      sql`update routine set begins=current_date-interval '1 month',next_due=current_date where id=${duty.id}`,
    );
    await generate();
    await generate();
  });
  expect((await due(duty.id)).owner).toBe(x); // original 2099 fixture sorts last in time
  const history = async (id: string) =>
    await (await a.request.get("/api/v1/occurrences?id=" + id)).json();
  expect(await history(schedule.id)).toHaveLength(1);
  expect(
    (await history(duty.id)).map((item: { owner: string }) => item.owner),
  ).toEqual([x, y]);
  const mark = { id: bill.id, version: 1, action: "Выполнено", amount: 101 };
  expect((await post(b.request, "occurrence", mark)).ok()).toBeFalsy();
  expect((await balance()).transfers[0].amount).toBe(1600);
  const paid = await Promise.all(
    [1, 2].map(() => post(a.request, "occurrence", mark)),
  );
  expect(paid.filter((x) => x.ok())).toHaveLength(1);
  expect((await due(schedule.id)).amount).toBe(101);
  await ok(a.request, "workspace/action", {
    id: (await due(schedule.id)).item,
    version: 1,
    action: "Отменено",
  });
  await ok(b.request, "groups/leave");
  expect(
    (await post(a.request, "occurrence", { ...mark, id: chore.id })).ok(),
  ).toBeFalsy();
  await Promise.all(
    [1, 2].map(() => ok(recipient.request, "repayment/respond", confirm)),
  );
  expect((await (await b.request.get(url)).json()).transfers[0].amount).toBe(
    1000,
  );
  expect(
    (await (await b.request.get("/api/v1/journal?period=" + period.id)).json())
      .rows.length,
  ).toBeGreaterThan(0);
  await ok(a.request, "carry", {
    period: period.id,
    item: task.id,
    epoch: (await group()).epoch,
  });
  expect(
    (
      await post(a.request, "carry", {
        period: period.id,
        item: task.id,
        epoch: (await group()).epoch,
      })
    ).ok(),
  ).toBeFalsy();
  expect((await b.request.get("/api/v1/balance")).status()).toBe(404);
  expect(
    (
      await post(a.request, "workspace/action", {
        id: task.id,
        action: "Готово",
        version: 1,
      })
    ).status(),
  ).toBe(404);
});
