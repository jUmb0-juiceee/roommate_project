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
