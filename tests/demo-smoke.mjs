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
    await page.screenshot({ path: "docs/screens/v02-" + login + ".png" });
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
