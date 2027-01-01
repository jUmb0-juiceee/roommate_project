import { it, expect } from "vitest";
import { settings, scenario, actor, scenarios } from "../../lab/config";
import { backup, entry } from "../../lab/review";
import { configuration } from "../../apps/api/environment";
const key = "a".repeat(64);
const env = {
  APP_ENV: "development",
  PRODUCT_LAB: "roommate-lab",
  LAB_KEY: key,
  LAB_RUNTIME: key,
  DATABASE_URL: "postgresql://lab_control:" + key + "@db:5432/room_lab",
};
it("requires local lab credentials, engine, database and mode together", () => {
  expect(settings(env).key).toBe(key);
  for (const change of [
    { APP_ENV: "production" },
    { PRODUCT_LAB: "true" },
    { LAB_KEY: "" },
    ...["room_demo", "room_test", "room_load06", "room_lab?schema=public"].map(
      (db) => ({ DATABASE_URL: env.DATABASE_URL.replace("room_lab", db) }),
    ),
  ])
    expect(() => settings({ ...env, ...change })).toThrow();
});
it("production must reject the isolated cluster", () => {
  expect(() =>
    configuration({
      ...env,
      ORIGIN: "https://room.example",
      APP_ENV: "production",
    }),
  ).toThrow();
});
it("scenario names and participant lists are closed", () => {
  expect(new Set(scenarios.map((s) => s[0])).size).toBe(scenarios.length);
  for (const [id, , , users] of scenarios)
    for (const u of users.split(" ")) expect(actor(id, u).login).toBe(u);
  for (const name of ["room_demo", "__proto__", "../../", "match;drop"])
    expect(() => scenario(name)).toThrow();
  expect(() => actor("match", "admin")).toThrow();
});
it("backup rejects duplicate IDs, dangling history, unknown versions and unbounded text", () => {
  const now = new Date().toISOString();
  const record = entry.parse({
    id: crypto.randomUUID(),
    feature: "chat",
    created: now,
    updated: now,
    kind: "UX",
    title: "A",
    revision: 1,
    version: "local",
  });
  const ok = { schema: 1, records: [record], history: [] };
  expect(backup.parse(ok)).toEqual(ok);
  for (const change of [
    { schema: 2 },
    { records: [record, record] },
    { history: [record] },
    { records: [{ ...record, body: "x".repeat(6001) }] },
    { sql: "" },
  ])
    expect(backup.safeParse({ ...ok, ...change }).success).toBe(false);
});
