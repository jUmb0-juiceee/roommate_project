import { strict as assert } from "node:assert";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
const source = process.argv[2];
const origin = "http://127.0.0.1:3000",
  base = "http://127.0.0.1:4016/api/v1/";
const run = (bin, ...args) =>
  execFileSync(bin, args, { encoding: "utf8", timeout: 120000 }).trim();
const docker = (...args) => run("docker", ...args);
const snapshot = (...args) =>
  run(process.execPath, "scripts/snapshot.mjs", ...args);
const checksum = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function api(path, cookie = "", body, expected = 200) {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      cookie,
      origin,
      "x-roommate": "1",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(r.status, expected, path.split("?")[0] + " HTTP " + r.status);
  return r;
}
async function login(account) {
  return (
    await api("auth/login", "", {
      email: account + "@room.test",
      password: "Roommate!2026",
    })
  ).headers
    .getSetCookie()[0]
    .split(";")[0];
}
const png = await sharp({
  create: { width: 12, height: 10, channels: 3, background: "green" },
})
  .png()
  .toBuffer();
async function probe(name, files) {
  assert.match(name, /^room_recovery_[0-9a-f]{16}$/);
  const volume = name + "_media";
  docker("volume", "inspect", "--format", "{{.Name}}", volume);
  const container = docker(
    "run",
    "--rm",
    "-d",
    "--network",
    "roommate_default",
    "-p",
    "127.0.0.1:4016:4000",
    "-e",
    "CONTAINER=true",
    "-e",
    "APP_ENV=development",
    "-e",
    "DEMO_MODE=false",
    "-e",
    "ORIGIN=" + origin,
    "-e",
    "JOBS_MODE=external",
    "-e",
    "DATABASE_URL=postgresql://room:localdemo@postgres:5432/" + name,
    "-v",
    volume + ":/app/media",
    "roommate-local",
  );
  const keepAlive = setInterval(() => {}, 1000);
  try {
    let online = false;
    for (let i = 0; i < 30 && !online; i++) {
      await delay(1000);
      online = await api("health/ready")
        .then(() => true)
        .catch(() => false);
    }
    assert(online);
    const flat = await login("flat"),
      intro = await login("intro"),
      thread = "aaaa0000-0000-4000-8000-000000000330";
    const results = {};
    for (const path of [
      "profile",
      "listings",
      "groups",
      "periods",
      "balance",
    ]) {
      const data = await (await api(path, flat)).json();
      if (Array.isArray(data)) assert(data.length);
      results[path] = checksum(JSON.stringify(data));
    }
    if (!files) {
      files = [];
      for (const purpose of ["photo", "chat"]) {
        const id = (
          await (
            await api("media/upload", intro, {
              purpose,
              data: "data:image/png;base64," + png.toString("base64"),
            })
          ).json()
        ).id;
        files.push(id);
        if (purpose === "chat")
          await api("messages/send", intro, {
            id: thread,
            body: "Проверка восстановления",
            nonce: randomUUID(),
            attachment: id,
          });
      }
    }
    const history = await (await api("messages?id=" + thread, intro)).json();
    assert(history.rows.some((row) => row.attachment === files[1]));
    results.messages = checksum(JSON.stringify(history.rows));
    for (const id of files) {
      const path = "media?id=" + id;
      await api(path, flat, undefined, 404);
      results[id] = checksum(
        Buffer.from(await (await api(path, intro)).arrayBuffer()),
      );
    }
    for (const cookie of [flat, intro]) await api("auth/logout", cookie, {});
    return { results, files };
  } finally {
    clearInterval(keepAlive);
    docker("stop", container);
  }
}
const before = await probe(source);
const id = snapshot("backup", source);
console.log("snapshot", id);
snapshot("verify", id);
const copy = JSON.parse(snapshot("restore", id));
const after = await probe(copy.name, before.files);
for (const [key, value] of Object.entries(before.results))
  assert.equal(after.results[key], value, "Mismatch " + key);
console.log({
  restored: copy.name,
  ms: copy.ms,
  assets: copy.assets,
  tables: copy.tables,
  checks: Object.keys(after.results).length,
});
