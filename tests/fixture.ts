import { test as base, expect } from "@playwright/test";
import { guard } from "./helpers";
export { expect };
export type { Page } from "@playwright/test";
export const test = base.extend<{ isolated: void }>({
  isolated: [
    async ({ browser, request }, use) => {
      guard();
      const ready = await request.get("/api/v1/health/ready");
      expect((await ready.json()).test).toBe(true);
      try {
        await use();
      } finally {
        await Promise.all(browser.contexts().map((c) => c.close()));
      }
    },
    { auto: true },
  ],
});
