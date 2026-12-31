import { it, expect } from "vitest";
import { analyticsOptions } from "../../apps/api/analytics";
import {
  productEvent,
  productNames,
  funnelInput,
} from "../../packages/contracts/analytics";
it.each(productNames)("v1 accepts %s", (name) => {
  expect(
    productEvent.safeParse({ name, version: 1, properties: {} }).success,
  ).toBe(true);
});
it.each([
  { version: 2 },
  { name: "unknown" },
  { properties: { email: "x" } },
  { body: "text" },
  { properties: { token: "x" } },
])("reject extra data %j", (extras) => {
  expect(
    productEvent.safeParse({
      name: "message_sent",
      version: 1,
      properties: {},
      ...extras,
    }).success,
  ).toBe(false);
});
it("defaults off, splits environments", () => {
  expect(analyticsOptions({})).toEqual({
    enabled: false,
    days: 90,
    environment: "development",
  });
  expect(analyticsOptions({ DEMO_MODE: "true" }).environment).toBe("demo");
  expect(analyticsOptions({ APP_ENV: "test" }).environment).toBe("test");
  expect(analyticsOptions({ APP_ENV: "production" }).environment).toBe(
    "production",
  );
});
it.each(["0", "1.5", "366", "abc"])("retention rejects %s", (days) => {
  expect(() => analyticsOptions({ ANALYTICS_RETENTION_DAYS: days })).toThrow();
});
it.each(["2023-02-29", "2023-12-31", "2025-01-01"])("invalid end %s", (to) => {
  expect(funnelInput.safeParse({ from: "2024-01-01", to }).success).toBe(false);
});
