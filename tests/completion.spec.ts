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
