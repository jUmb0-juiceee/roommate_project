import { test, expect } from "./fixture";
import { listing, ok, post, user } from "./helpers";
import { responseSchemas as contracts } from "../packages/contracts/api";

test("v0.9 HTTP responses, staff restrictions and revoked session", async ({
  page,
}) => {
  await user(page, "Мила");
  const r = page.request;
  await ok(r, "listings", listing);
  for (const path of [
    "profile",
    "groups",
    "people",
    "blocks",
    "notifications",
    "listings",
    "my/listings",
    "applications",
    "saved",
    "searches",
    "people/searches",
    "conversations",
    "activity",
  ] as const) {
    const response = await r.get("/api/v1/" + path);
    expect(response.status(), path).toBe(200);
    const rows = contracts[`GET ${path}` as const].parse(await response.json());
    if (path === "my/listings") expect(rows).toHaveLength(1);
  }
  expect((await r.get("/api/v1/admin/users")).status()).toBe(403);
  for (const path of [
    "notifications/read",
    "notifications/clear",
    "auth/logout",
  ] as const) {
    contracts[`POST ${path}` as const].parse(await ok(r, path));
  }
  expect((await r.get("/api/v1/profile")).status()).toBe(401);
  expect((await post(r, "notifications/clear")).status()).toBe(401);
});

test("v0.9 admin JSON and alternative response formats", async ({ page }) => {
  await user(page, "Ирина", {}, "admin");
  const r = page.request;
  for (const path of [
    "admin/listings",
    "admin/users",
    "admin/retention",
    "admin/stages",
    "admin/analytics",
  ] as const) {
    const response = await r.get("/api/v1/" + path);
    expect(response.status(), path).toBe(200);
    contracts[`GET ${path}` as const].parse(await response.json());
  }
  const csv = await r.get("/api/v1/admin/analytics?csv=1");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const { paths } = await (await r.get("/api/docs-json")).json();
  for (const [path, type] of [
    ["admin/analytics", "text/csv"],
    ["calendar", "text/calendar"],
    ["meeting/calendar", "text/calendar"],
    ["media", "image/webp"],
    ["messages/stream", "text/event-stream"],
  ]) {
    expect(
      paths["/api/v1/" + path].get.responses[200].content[type],
    ).toBeDefined();
  }
});
