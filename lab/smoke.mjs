import assert from "node:assert/strict";
const root = "http://127.0.0.1:3099";
let cookie = "";
async function post(path, data = {}, status = 200, origin = root) {
  const r = await fetch(root + "/lab/" + path, {
    method: "POST",
    headers: {
      cookie,
      origin,
      "x-product-lab": "1",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(60000),
  });
  assert.equal(r.status, status, path);
  if (status !== 200) return;
  const token = r.headers.getSetCookie()[0]?.split(";")[0];
  if (token)
    cookie = path === "login" ? token : cookie.split(";")[0] + "; " + token;
  return r.json();
}
await post("state", {}, 401);
await post("login", { key: "bad" }, 403);
await post("login", { key: process.env.LAB_KEY });
await post("state", {}, 403, "http://127.0.0.1:3000");
await post("scenario", { op: "reset", id: "room_demo" }, 409);
await post("scenario", { op: "prepare", id: "match", sql: "bad" }, 400);
await post("execute", {}, 404);
await post("preview", { schema: 2, records: [], history: [] }, 400);
const before = await post("state");
const first = await post("backup");
const preview = await post("preview", first);
assert.equal(preview.conflicts, first.records.length);
for (const s of before.scenarios) {
  const id = s.id;
  const facts = await post("scenario", { id, op: "prepare" });
  assert.ok(facts.ok, id + " initial state has changed");
  const again = await post("scenario", { id, op: "prepare" });
  assert.deepEqual(again, facts);
  await post("scenario", { id, op: "clear" }, 409);
  const [a] = s.actors;
  const { path } = await post("enter", { id, login: a.login });
  const r = await fetch(root + path, { headers: { cookie } });
  assert.ok(r.ok, id + " page " + r.status);
  const me = await (
    await fetch(root + "/api/v1/auth/me", { headers: { cookie } })
  ).json();
  assert.equal(me.role, a.role);
  console.log(id, "ok", facts.accounts, path);
}
const after = await post("state");
assert.equal(
  new Set(after.prepared.map((x) => x.id)).size,
  before.scenarios.length,
);
assert.deepEqual(await post("backup"), first);
if (before.active) await post("scenario", { op: "prepare", id: before.active });
console.log("checked", before.scenarios.length);
