import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const compose = (...args) =>
  execFileSync(
    "docker",
    ["compose", "-p", "roommate-scale", "-f", "compose.scale.yaml", ...args],
    { encoding: "utf8", timeout: 60000 },
  ).trim();
const origin = "http://127.0.0.1:3087";
const api = (path, init) =>
  fetch(origin + "/api/v1/" + path, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
const sql = (q) =>
  compose(
    "exec",
    "-T",
    "db",
    "psql",
    "-X",
    "-U",
    "room",
    "room_load06",
    "-Atc",
    q,
  );
const stats = (name) =>
  compose(
    "exec",
    "-T",
    name,
    "node",
    "-e",
    "fetch('http://127.0.0.1:9090/metrics').then(r=>r.text()).then(s=>console.log(s))",
  );
assert.equal(process.env.APP_ENV, "test");
assert.equal(sql("select current_database()"), "room_load06");
assert.equal(
  sql(
    "select count(*) from account where email not like '%@synthetic.invalid'",
  ),
  "0",
);
for (const service of ["api-a", "api-b", "worker"]) {
  const metrics = stats(service);
  assert(
    metrics.includes("roommate_rss_bytes") &&
      !metrics.includes("@synthetic.invalid"),
  );
  console.log(service, metrics.match(/^roommate_jobs_total .+/m)?.[0]);
}
assert((await api("health/ready")).ok);
const seconds = Number(
  sql(
    "select coalesce(ceil(extract(epoch from max(expires)-now())),0) from request_bucket where bucket like 'auth:%'",
  ),
);
if (seconds > 0) await delay(Math.min(seconds + 1, 62) * 1000);
const names = new Set();
for (let i = 1; i <= 36; i++) {
  const res = await api("auth/register", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "x-roommate": "1",
      "x-forwarded-for": "192.0.2." + i,
    },
    body: "{}",
  });
  names.add(res.headers.get("x-roommate-instance"));
  assert.equal(res.status, i === 36 ? 429 : 400);
  if (i === 36) {
    assert(Number(res.headers.get("retry-after")) > 0);
    assert.equal((await res.json()).requestId, res.headers.get("x-request-id"));
  }
}
assert.deepEqual(names, new Set(["api-a", "api-b"]));
console.log("35 validation refusals, 1 shared limit, 2 replicas");
if (process.argv.includes("--database")) {
  assert.equal(process.env.ALLOW_SCALE_STOP, "1");
  const fingerprint =
    "select count(*),coalesce(sum(amount),0) from work_item where kind='Расходы'";
  const before = sql(fingerprint);
  try {
    compose("stop", "-t", "10", "db");
    assert((await api("health/live")).ok);
    const ready = await api("health/ready");
    assert(ready.status >= 500);
    const profile = await api("profile");
    assert.equal(profile.status, 503);
    console.log("database offline", ready.status, profile.status);
  } finally {
    compose("start", "db");
  }
  const start = performance.now();
  const ok = new Set();
  for (let i = 0; i < 30 && ok.size < 2; i++) {
    await delay(500);
    const res = await api("health/ready");
    if (res.ok) ok.add(res.headers.get("x-roommate-instance"));
  }
  assert.equal(ok.size, 2);
  assert.equal(sql(fingerprint), before);
  console.log(
    "both ready after start ms",
    Math.round(performance.now() - start),
  );
}
