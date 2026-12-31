import { test, expect } from "./fixture";
import { post, user, ok, password } from "./helpers";
import {
  responseSchemas as schemas,
  apiFailure,
} from "../packages/contracts/api";
test("session responses exclude secrets and revocation requires ownership", async ({
  page,
  browser,
  request,
}) => {
  const get = async (path: string) =>
    (await page.request.get("/api/v1/" + path)).json();
  expect(schemas["GET session"].parse(await get("session"))).toEqual({
    guest: true,
  });
  const email = crypto.randomUUID() + "@user.test";
  const { id } = schemas["POST auth/register"].parse(
    await ok(page.request, "auth/register", {
      email,
      password,
      name: "Тимур",
      adult: "on",
      terms: "on",
    }),
  );
  expect(schemas["GET auth/me"].parse(await get("auth/me")).id).toBe(id);
  schemas["GET preferences"].parse(await get("preferences"));
  const b = await browser.newPage();
  await user(b, "Вера");
  const sessions = async () =>
    schemas["GET sessions"].parse(await get("sessions"));
  const [current] = await sessions();
  expect(current.current_session).toBe(true);
  for (const client of [b.request, page.request]) {
    const denied = await post(client, "sessions/revoke", { id: current.id });
    expect(denied.status()).toBe(404);
    apiFailure.parse(await denied.json());
  }
  expect(
    schemas["POST auth/login"].parse(
      await ok(request, "auth/login", { email, password }),
    ).id,
  ).toBe(id);
  const other = (await sessions()).find((s) => !s.current_session)!;
  expect(
    schemas["POST sessions/revoke"].parse(
      await ok(page.request, "sessions/revoke", { id: other.id }),
    ).id,
  ).toBe(other.id);
  expect((await request.get("/api/v1/auth/me")).status()).toBe(401);
  expect(
    (await post(page.request, "sessions/revoke", { id: other.id })).status(),
  ).toBe(404);
});
test("ordinary users and guests cannot read administrative aggregates", async ({
  page,
  request,
}) => {
  await user(page, "Тимур");
  for (const endpoint of [
    "analytics",
    "stages",
    "retention",
    "metrics",
    "product-funnel?from=2025-01-01&to=2025-01-02",
  ]) {
    const path = "/api/v1/admin/" + endpoint;
    expect((await request.get(path)).status()).toBe(401);
    expect((await page.request.get(path)).status()).toBe(403);
  }
});
