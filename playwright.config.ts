import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: process.env.API_ONLY
      ? "http://127.0.0.1:4000"
      : "http://127.0.0.1:3000",
    channel: process.platform === "win32" ? "msedge" : undefined,
    trace: "retain-on-failure",
  },
});
