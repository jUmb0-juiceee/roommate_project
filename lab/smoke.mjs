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
const counters = await post("counters");
const expected = {
  complete: { profile_completed: 1, user_registered: 1 },
  scheduled: { viewing_scheduled: 1 },
  settled: { repayment_confirmed: 1 },
  joined: {
    group_created: 1,
    group_member_joined: 1,
    interest_sent: 1,
    mutual_match_created: 2,
  },
  thread: { message_sent: 2 },
};
for (const [id, counts] of Object.entries(expected)) {
  if (
    before.prepared.some((p) => p.id === id) &&
    !process.argv.includes("--baseline")
  )
    continue;
  for (const [name, n] of Object.entries(counts))
    assert.equal(
      counters.find((r) => r.id === id && r.name === name)?.n,
      n,
      id + " " + name,
    );
}
const steps = (await post("events")).slice(0, 3);
const funnel = { from: "2026-01-01", to: "2026-01-31", days: 2, steps };
assert.equal((await post("funnel", funnel))[0].users, 24);
assert.equal(
  (await post("funnel", { ...funnel, steps: steps.reverse() }))[2].users,
  0,
);
const after = await post("state");
assert.equal(
  new Set(after.prepared.map((x) => x.id)).size,
  before.scenarios.length,
);
assert.deepEqual(await post("backup"), first);
if (before.active) await post("scenario", { op: "prepare", id: before.active });
console.log("checked", before.scenarios.length);

// Only on an ephemeral GitHub runner with a brand new lab.
if (
  process.env.GITHUB_ACTIONS === "true" &&
  !before.prepared.length &&
  !first.records.length
) {
  const data = { title: "CI", kind: "Вопрос", feature: "matching" };
  const note = await post("save", { revision: 0, data });
  const update = {
    revision: 1,
    id: note.id,
    data: { ...data, body: "История" },
  };
  await post("save", update);
  await post("save", update, 409);
  const saved = await post("backup");
  assert.equal(saved.history.length, 1);
  const id = "move";
  const previous = after.prepared.find((p) => p.id === id);
  const reset = await post("scenario", {
    op: "reset",
    id,
    confirm: ["reset", id, previous.created].join(":"),
  });
  assert(reset.ok);
  const fresh = (await post("state")).prepared.find((p) => p.id === id);
  assert.notEqual(previous.created, fresh.created);
  await post(
    "scenario",
    { op: "reset", id, confirm: ["reset", id, previous.created].join(":") },
    409,
  );
  await post("scenario", {
    op: "clear",
    id,
    confirm: ["clear", id, fresh.created].join(":"),
  });
  assert(!(await post("state")).prepared.find((p) => p.id === id));
  assert((await post("scenario", { op: "prepare", id })).ok);
  assert.deepEqual(saved, await post("backup"));

  const second = { ...note, id: crypto.randomUUID(), revision: 1 };
  const backup = { schema: 1, records: [second], history: [] };
  assert.deepEqual(await post("preview", backup), {
    imported: 1,
    conflicts: 0,
  });
  assert.deepEqual(await post("restore", backup), {
    imported: 1,
    conflicts: 0,
  });
  assert.deepEqual(await post("restore", backup), {
    imported: 0,
    conflicts: 1,
  });
  assert.equal((await post("backup")).records.length, 2);
  assert.deepEqual(
    (await post("state")).prepared.filter((x) => x.id !== id),
    after.prepared.filter((x) => x.id !== id),
  );
  console.log("reset, replay, clear, history, import OK");
}
