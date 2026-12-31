import { chromium, expect } from "@playwright/test";
const url = "http://127.0.0.1:3000";
const ready = await fetch(url + "/api/v1/health/ready").then((r) => r.json());
if (!ready.demo || ready.test) throw Error("Local demo only");
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
});
try {
  for (const [login, path, selector] of [
    ["anna", "/people?scope=in", "article"],
    ["max", "/people", "h1"],
    ["ira", "/people", "h1"],
    ["intro2", "/messages", "h1"],
    ["pair2", "/group", "h1"],
    ["flat2", "/group", "h1"],
    ["flat3", "/group", "h1"],
    ["owner", "/listings", "article"],
    ["team", "/group", "article"],
    ["team2", "/group", "article"],
    ["admin", "/admin", "summary"],
    ["intro", "/messages?id=aaaa0000-0000-4000-8000-000000000330", "article"],
    ["pair", "/group", "article"],
    ["home", "/group", "article"],
    ["moderator", "/admin", "h1"],
    ["flat", "/group", "h1"],
    ["former", "/group", "h1"],
  ]) {
    const page = await browser.newPage({ baseURL: url });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("/login");
    await page.getByRole("button", { name: login, exact: true }).click();
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await page.waitForURL("**/app");
    await expect(page.getByText("Новые объявления")).toBeVisible();
    await page.setViewportSize({
      width: login === "anna" ? 390 : 1440,
      height: 950,
    });
    await page.goto(path);
    await expect(page.locator("main " + selector).first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByText(/Демонстрационные данные/)).toBeVisible();
    await expect(page.getByText("Загрузка…", { exact: true })).toHaveCount(0);
    if (login === "pair" || login === "home") {
      const tab = login === "pair" ? "Переезд" : "Расходы";
      await page.getByRole("button", { name: tab, exact: true }).click();
      await expect(
        page.getByRole("heading", {
          name: login === "pair" ? "Заказать машину" : "Интернет",
        }),
      ).toBeVisible();
      await page
        .getByText("План группы", { exact: true })
        .scrollIntoViewIfNeeded();
    }
    if (login === "intro") {
      await page.getByText("Знакомство · вопросы и встреча").click();
      await expect(page.getByText("Опрос для двоих")).toBeVisible();
    }
    if (["intro", "pair", "home"].includes(login))
      await page.screenshot({
        path: "test-results/demo/v03-" + login + ".png",
        fullPage: true,
      });
    if (login === "pair") {
      const conditions = page
        .getByText("Условия · Доступно", { exact: true })
        .first();
      await conditions.click();
      await conditions
        .locator("..")
        .screenshot({ path: "test-results/demo/v05-card.png" });
      await conditions.click();
      const summary = page
        .getByText("Предложить свои доли", { exact: true })
        .first();
      await summary.click();
      const form = summary.locator("..");
      await form.getByLabel("Делить расходы по процентам").check();
      const rent = form
        .getByRole("group", { name: /Аренда/ })
        .first()
        .getByRole("spinbutton");
      const submit = form.getByRole("button", {
        name: "Предложить рассчитанные суммы",
      });
      await rent.nth(0).fill("60");
      await expect(submit).toBeDisabled();
      await rent.nth(1).fill("40");
      await expect(submit).toBeEnabled();
    }
    if (login === "flat" || login === "former") {
      const mobile = login === "former";
      await page.setViewportSize({ width: mobile ? 375 : 1440, height: 910 });
      const periods = page.getByText("История составов и взаиморасчёты", {
        exact: true,
      });
      await periods.click();
      if (mobile) {
        await expect(page.getByText("Последний счёт за свет")).toBeVisible();
        await expect(page.getByText("Записать возмещение")).toBeVisible();
        await expect(page.getByText("Общий холодильник")).toHaveCount(0);
      } else {
        const settlement = page
          .getByText("Залог и выезд", { exact: true })
          .first();
        await settlement.click();
        await expect(page.getByText(/Вернули первую часть/)).toBeVisible();
        await page.getByLabel("Расчёт при выезде").selectOption({ index: 1 });
        await settlement
          .locator("..")
          .screenshot({ path: "test-results/demo/v05-bond.png" });
        await settlement.click();
        await page.getByText("Бюджет на месяц", { exact: true }).click();
        await expect(page.getByText(/Учтено .*моя доля/)).toBeVisible();
        await page.getByText("Регулярные платежи", { exact: true }).click();
        await page.getByRole("button", { name: /Домашний интернет/ }).click();
        await expect(
          page.getByRole("button", { name: "Записать оплату в расходы" }),
        ).toBeVisible();
        await page.getByText("Регулярные платежи", { exact: true }).click();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(mobile ? 375 : 1440);
      await periods
        .locator("..")
        .screenshot({ path: "test-results/demo/v04-" + login + ".png" });
      if (!mobile) {
        await page
          .getByText("Групповые подписки на жильё", { exact: true })
          .click();
        await expect(
          page.getByText("Квартира на троих", { exact: true }),
        ).toBeVisible();
        await page
          .getByRole("button", { name: "Инвентарь", exact: true })
          .click();
        await expect(
          page.getByRole("heading", { name: "Общий холодильник" }),
        ).toBeVisible();
      }
    }
    expect(errors).toEqual([]);
    const response = await page.request.post("/api/v1/auth/logout", {
      headers: { origin: url, "x-roommate": "1" },
      data: {},
    });
    expect(response.ok()).toBe(true);
    await page.context().close();
    console.log(login + " ok");
  }
} finally {
  await browser.close();
}
