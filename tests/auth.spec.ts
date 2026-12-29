import { test, expect } from "./fixture";
test("registration, CSRF, revocation and roles", async ({ request: r }) => {
  const d = {
    email: Date.now() + "@user.test",
    name: "Олег",
    password: "Example!12345",
    terms: "on",
    adult: "on",
  };
  const post = (path: string, data: object) =>
    r.post("/api/v1/" + path, {
      data,
      headers: { origin: "http://127.0.0.1:3000", "x-roommate": "1" },
    });
  expect((await r.get("/api/v1/auth/me")).status()).toBe(401);
  expect((await r.post("/api/v1/auth/register", { data: d })).status()).toBe(
    403,
  );
  for (const data of [
    { ...d, adult: false },
    { ...d, role: "admin" },
  ])
    expect((await post("auth/register", data)).status()).toBe(400);
  expect((await post("auth/register", d)).status()).toBe(200);
  expect((await post("auth/register", d)).status()).toBe(409);
  expect((await r.get("/api/v1/auth/me")).status()).toBe(200);
  expect((await post("auth/logout", {})).status()).toBe(200);
  expect((await r.get("/api/v1/auth/me")).status()).toBe(401);
  expect(
    (
      await post("auth/login", { email: d.email, password: d.password + "!!" })
    ).status(),
  ).toBe(401);
});
