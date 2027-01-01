import { features, journeys, modules, byId, brief } from "./public/registry.js";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
const migration = readdirSync("prisma/migrations")
  .filter((p) => /^\d/.test(p))
  .map((p) => readFileSync("prisma/migrations/" + p + "/migration.sql", "utf8"))
  .join("\n");
assert.equal(new Set(features.map((f) => f.id)).size, features.length);
assert.equal(new Set(modules).size, modules.length);
const conf = readFileSync("lab/config.ts", "utf8");
const src = readFileSync("packages/contracts/analytics.ts", "utf8");
for (const f of features) {
  assert(modules.includes(f.module));
  assert(conf.includes('"' + f.demo + '"'), f.demo);
  for (const p of [f.test, ...f.files]) assert(existsSync(p), p);
  for (const t of f.tables.split(" "))
    assert(new RegExp("create table " + t + "\\b", "i").test(migration), t);
  for (const e of f.events) assert(src.includes('"' + e + '"'), e);
}
for (const j of journeys) for (const id of j.steps) assert(byId(id), id);
assert(
  brief([{ title: "X", feature: "chat", body: "owner" }]).includes("owner"),
);
if (process.argv[2]) {
  const r = await fetch("http://127.0.0.1:3000/api/docs-json");
  assert(r.ok);
  const paths = Object.keys((await r.json()).paths).map((p) => p.slice(8));
  const endpoints = new Set(features.flatMap((f) => f.api));
  assert.deepEqual(
    [...endpoints].filter((p) => !paths.includes(p)),
    [],
  );
  console.log(
    "Unmapped routes",
    paths.filter((p) => !endpoints.has(p)),
  );
}
console.log(
  modules.length,
  "modules",
  features.length,
  "features",
  journeys.length,
  "journeys",
);
