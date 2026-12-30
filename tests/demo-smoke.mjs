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
    ["owner", "/listings", "article"],
    ["team", "/group", "article"],
    ["admin", "/admin", "summary"],
    ["intro", "/messages?id=aaaa0000-0000-4000-8000-000000000330", "article"],
    ["pair", "/group", "article"],
    ["home", "/group", "article"],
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
        path: "docs/screens/v03-" + login + ".png",
        fullPage: true,
      });
    if (login === "pair") {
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
