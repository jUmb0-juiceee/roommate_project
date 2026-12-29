import { test, expect } from "./fixture";
import { listing, user } from "./helpers";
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
