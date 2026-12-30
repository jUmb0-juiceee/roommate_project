import { test, expect } from "./fixture";
import { user, ok, post, listing } from "./helpers";
test("isolated groups, concurrent invitations, capacity and revocation", async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage(),
    c = await browser.newPage(),
    d = await browser.newPage(),
    e = await browser.newPage();
  const x = await user(a, "Олег"),
    y = await user(b, "Вера"),
    z = await user(c, "Лена"),
    w = await user(d, "Андрей"),
    v = await user(e, "Павел");
  for (const [p, id] of [
    [a, x],
    [b, y],
  ] as const)
    for (const [q, dst] of [
      [c, z],
      [d, w],
      [e, v],
    ] as const) {
      await ok(p.request, "interests", { id: dst, action: "like" });
      await ok(q.request, "interests", { id, action: "like" });
    }
  const g = await ok(a.request, "groups"),
    h = await ok(b.request, "groups");
  await ok(a.request, "groups/invite", { id: z });
  await ok(b.request, "groups/invite", { id: z });
  const results = await Promise.all(
    [g, h].map((t) =>
      post(c.request, "groups/respond", { id: t.id, accept: true }),
    ),
  );
  expect(results.filter((x) => x.ok())).toHaveLength(1);
  const group = await (await c.request.get("/api/v1/groups")).json();
  const leader = group.id === g.id ? a : b;
  const invite = () => post(leader.request, "groups/invite", { id: w });
  expect((await invite()).status()).toBe(409);
  await ok(leader.request, "groups/recruit", { open: true });
  expect((await invite()).status()).toBe(409);
  await ok(c.request, "groups/recruit", { open: true });
  await Promise.all([
    invite(),
    ok(c.request, "groups/recruit", { open: false }),
  ]);
  expect(
    (
      await post(d.request, "groups/respond", { id: group.id, accept: true })
    ).status(),
  ).toBe(404);
  await ok(c.request, "groups/recruit", { open: true });
  await ok(leader.request, "groups/invite", { id: w });
  await ok(c.request, "groups/review", { id: w, approve: true });
  await ok(d.request, "groups/respond", { id: group.id, accept: true });
  expect(
    (await post(leader.request, "groups/invite", { id: v })).status(),
  ).toBe(409);
  await ok(c.request, "block", { id: w });
  expect(
    (await c.request.get("/api/v1/messages?id=" + group.id)).status(),
  ).toBe(404);
  expect(
    (await (await d.request.get("/api/v1/groups")).json()).members.length,
  ).toBe(2);
});
test("moderator limits, suspension and owner access", async ({
  browser,
  page: a,
  request: r,
}) => {
  const b = await browser.newPage(),
    m = await browser.newPage();
  const x = await user(a, "Тест");
  await user(b, "Наблюдатель");
  await user(m, "Модератор", {}, "moderator");
  const dto = { id: x, action: "admin", reason: "Запрос" };
  expect((await post(b.request, "admin/users", dto)).status()).toBe(403);
  expect((await post(m.request, "admin/users", dto)).status()).toBe(403);
  expect((await r.get("/api/v1/people")).status()).toBe(401);
  const draft = await ok(a.request, "listings", listing);
  expect(
    await (await b.request.get("/api/v1/listings?id=" + draft.id)).json(),
  ).toEqual([]);
  await ok(m.request, "admin/users", { ...dto, action: "suspend" });
  expect((await a.request.get("/api/v1/auth/me")).status()).toBe(401);
  expect(
    (await post(b.request, "interests", { id: x, action: "like" })).status(),
  ).toBe(404);
});
