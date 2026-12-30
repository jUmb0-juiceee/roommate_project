import { test, expect } from "./fixture";
import { listing, user, ok } from "./helpers";
test("author form creates a draft and submits it without exposing drafts to guests", async ({
  page,
  request,
}) => {
  await user(page, "Автор");
  await page.goto("/listings?new=1");
  await page.getByText("Новое объявление").waitFor();
  const values: Record<string, unknown> = { ...listing, ...listing.details };
  for (const [name, value] of Object.entries(values)) {
    const el = page.locator('form [name="' + name + '"]');
    if (!(await el.count())) continue;
    if (name === "rights") await el.check();
    else if (await el.evaluate((e) => e.tagName === "SELECT"))
      await el.selectOption(String(value));
    else await el.fill(String(value));
  }
  await page.getByText("Сохранить объявление").click();
  await page.waitForURL("**/listings", { timeout: 15000 });
  await expect(page.getByText(listing.title)).toBeVisible();
  await page.getByText("На модерацию").click();
  await expect(page.getByText(/На проверке/)).toBeVisible();
  const [l] = await (await page.request.get("/api/v1/my/listings")).json();
  expect(
    await (await request.get("/api/v1/listings?id=" + l.id)).json(),
  ).toEqual([]);
});
test("settings forms and private manual tracker", async ({ page }) => {
  await user(page, "Ника");
  await page.goto("/blocks");
  await page.getByText("Поиски", { exact: true }).click();
  await page.getByText("Сохранить настройки").click();
  await expect(page.getByRole("status")).toContainText("Готово");
  await page.reload();
  await expect(page.locator('[value="Поиски"]')).toBeChecked();
  await page.goto("/saved");
  await page.getByText("Добавить внешнюю ссылку").click();
  for (const [name, value] of Object.entries({
    url: "https://example.org/",
    title: "Ручной пример",
    price: "45000",
  }))
    await page.locator("[name=" + name + "]").fill(value);
  await page.getByText("Сохранить ссылку").click();
  await page.locator("[name=action]").selectOption("Связались");
  await page.getByText("Обновить вручную").click();
  await expect(
    page.getByText(/со слов пользователя · Связались/),
  ).toBeVisible();
});

test("mobile task from group to calendar with access after reload", async ({
  page,
}) => {
  await user(page, "Ирина");
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto("/group");
  await page.getByRole("button", { name: "Создать группу" }).click();
  const tasks = page.getByRole("button", { name: "Задачи", exact: true });
  await tasks.click();
  await page.getByText("Новая запись", { exact: true }).click();
  await page
    .getByLabel("Название", { exact: true })
    .fill("Подготовить коробки");
  await page.locator("form input[name=due]").fill("2099-01-03");
  await page.getByRole("button", { name: "Добавить · Задачи" }).click();
  await expect(
    page.getByRole("heading", { name: "Подготовить коробки" }),
  ).toBeVisible();
  await page.reload();
  await page.getByText("Календарь · ближайшие события").click();
  await expect(
    page.getByRole("link", { name: /Подготовить коробки/ }),
  ).toBeVisible();
  await tasks.click();
  await page.getByRole("button", { name: "Готово", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /Подготовить коробки/ }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

test("former member records reimbursement on mobile and recipient confirms in archive", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage({ viewport: { width: 375, height: 840 } });
  const x = await user(a, "Кира"),
    y = await user(b, "Сергей");
  await ok(a.request, "interests", { id: y, action: "like" });
  await ok(b.request, "interests", { id: x, action: "like" });
  await ok(a.request, "groups/invite", { id: y });
  const group = async () => (await a.request.get("/api/v1/groups")).json();
  await ok(b.request, "groups/respond", {
    id: (await group()).id,
    accept: true,
  });
  await ok(a.request, "workspace", {
    kind: "Расходы",
    owner: x,
    participants: [x, y],
    method: "Проценты",
    values: [2500, 7500],
    title: "Фильтр",
    amount: 10000,
    due: "2026-01-01",
    epoch: (await group()).epoch,
    nonce: crypto.randomUUID(),
  });
  await ok(b.request, "groups/leave");
  for (const p of [a, b]) {
    await p.goto("/group");
    await p
      .getByText("История составов и взаиморасчёты", { exact: true })
      .click();
  }
  await a.getByRole("button", { name: /№2/ }).click();
  await b.getByLabel(/Возвращено/).fill("75");
  await b.getByRole("button", { name: "Записать возмещение" }).click();
  await expect(
    b.locator("article").filter({ hasText: /Сергей → Кира .*Ожидает/ }),
  ).toBeVisible();
  expect(
    await b.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await a.reload();
  await a
    .getByText("История составов и взаиморасчёты", { exact: true })
    .click();
  await a.getByRole("button", { name: /№2/ }).click();
  a.once("dialog", (d) => d.accept());
  await a.getByRole("button", { name: "Получено", exact: true }).click();
  await expect(a.getByText(/Кира · расчёт закрыт/)).toBeVisible();
  await b.reload();
  await b
    .getByText("История составов и взаиморасчёты", { exact: true })
    .click();
  await expect(b.getByText(/Сергей · расчёт закрыт/)).toBeVisible();
});

test("join by fragment with both confirmations", async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage({ viewport: { width: 375, height: 844 } });
  await user(a, "Кира");
  await user(b, "Макс");
  await ok(a.request, "groups");
  await a.goto("/group");
  await a.getByText("Одноразовое приглашение").click();
  await a.getByRole("button", { name: "Создать ссылку" }).click();
  const url = await a.getByLabel("Ссылка для знакомого").inputValue();
  await b.goto(url);
  await b.getByRole("button", { name: "Запросить вступление" }).click();
  await expect(b.getByText(/Запрос отправлен/)).toBeVisible();
  await a.reload();
  await a.getByRole("button", { name: "Согласовать приглашение" }).click();
  await b
    .getByRole("button", { name: "Вступить", exact: true })
    .click({ timeout: 15000 });
  await expect(
    b.getByRole("heading", { name: "Группа · активна" }),
  ).toBeVisible();
});
