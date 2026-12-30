import { test, expect } from "./fixture";
import { user } from "./helpers";
test("responsive private and public pages", async ({ page }) => {
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") issues.push(m.text());
  });
  await user(page, "Тестовый пользователь");
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      "/",
      "/people",
      "/housing",
      "/listings?new=1",
      "/profile",
    ]) {
      const catalogue =
        route === "/housing"
          ? page.waitForResponse((r) => r.url().includes("/api/v1/listings?"), {
              timeout: 15000,
            })
          : null;
      await page.goto(route);
      if (catalogue) expect((await catalogue).status()).toBe(200);
      await page
        .locator("header")
        .getByText("Тестовый пользователь")
        .waitFor({ timeout: 15000 });
      await page.locator("main h1,main h2").first().waitFor({ timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route,
      ).toBeLessThanOrEqual(width);
      if (route === "/")
        await page.screenshot({ path: "test-results/home-" + width + ".png" });
    }
  }
  expect(issues).toEqual([]);
});
