import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import sharp from "sharp";
import { persona } from "../tests/helpers";
const origin = "http://127.0.0.1:3087",
  base = origin + "/api/v1/";
const docker = (...args: string[]) =>
  execFileSync(
    "docker",
    ["compose", "-p", "roommate-scale", "-f", "compose.scale.yaml", ...args],
    { encoding: "utf8", timeout: 60000 },
  ).trim();
const seen = new Set<string>();
async function call(path: string, cookie = "", body?: object, expected = 200) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      cookie,
      "x-roommate": "1",
      "content-type": "application/json",
      "x-forwarded-for": "192.0.2." + Math.ceil(Math.random() * 200),
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(
    response.status,
    expected,
    path.split("?")[0] + " HTTP " + response.status,
  );
  const instance = response.headers.get("x-roommate-instance");
  assert(instance === "api-a" || instance === "api-b");
  assert(response.headers.get("x-request-id"));
  seen.add(instance);
  return { response, instance };
}
async function account(name: string) {
  const email = randomUUID() + "@synthetic.invalid",
    password = randomBytes(24).toString("hex");
  const login = await call("auth/register", "", {
    email,
    password,
    name,
    adult: "on",
    terms: "on",
  });
  const cookie = login.response.headers.getSetCookie()[0].split(";")[0];
  const { id } = await login.response.json();
  await call("profile", cookie, {
    data: { ...persona, name },
    state: "Активна",
  });
  const replicas = new Set<string>();
  for (let i = 0; i < 8 && replicas.size < 2; i++) {
    const result = await call("profile", cookie);
    replicas.add(result.instance);
    assert.equal((await result.response.json()).name, name);
  }
  assert.equal(replicas.size, 2);
  return { id, cookie, email, password };
}
async function check() {
  assert.equal(process.env.APP_ENV, "test");
  assert(docker("ps", "-q", "api-a") && docker("ps", "-q", "api-b"));
  assert.equal(
    docker(
      "exec",
      "-T",
      "db",
      "psql",
      "-U",
      "room",
      "room_load06",
      "-Atc",
      "select current_database()",
    ),
    "room_load06",
  );
  const ready = await (await call("health/ready")).response.json();
  assert(ready.ok && !ready.demo);
  const a = await account("Анна"),
    b = await account("Михаил");
  await call("interests", a.cookie, { id: b.id, action: "like" });
  const { id } = await (
    await call("interests", b.cookie, { id: a.id, action: "like" })
  ).response.json();
  assert(id);
  const png = await sharp({
    create: { width: 12, height: 10, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const asset = await call("media/upload", a.cookie, {
    data: "data:image/png;base64," + png.toString("base64"),
  });
  const media = "media?id=" + (await asset.response.json()).id;
  await call(media, b.cookie, undefined, 404);
  const blob = Buffer.from(
    await (await call(media, a.cookie)).response.arrayBuffer(),
  );
  assert(blob.length > 0);
  const stream = await call("messages/stream?id=" + id, a.cookie);
  const reader = stream.response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  async function sync() {
    let frame = "";
    while (!frame.includes("data: sync")) {
      const part = await reader.read();
      assert(!part.done);
      frame += part.value;
    }
    assert(!frame.includes("проверка"));
  }
  await sync();
  const message = { id, body: "проверка", nonce: randomUUID() };
  await call("messages/send", b.cookie, message);
  await sync();
  await reader.cancel();
  const stop = process.argv.includes("--failover");
  const target = stream.instance;
  if (stop) assert.equal(process.env.ALLOW_SCALE_STOP, "1");
  try {
    if (stop) docker("stop", "-t", "10", target);
    const start = performance.now();
    const surviving = await call("profile", a.cookie);
    if (stop) assert.notEqual(surviving.instance, target);
    console.log("first profile ms", Math.round(performance.now() - start));
    const resumed = await call("messages/stream?id=" + id, a.cookie);
    const live = resumed.response
      .body!.pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = "";
    while (!buffer.includes("data: sync")) {
      const part = await live.read();
      assert(!part.done);
      buffer += part.value;
    }
    await live.cancel();
    await call("messages/send", b.cookie, message);
    const history = await (
      await call("messages?id=" + id, a.cookie)
    ).response.json();
    assert.equal(history.rows.length, 1);
    assert.equal(history.rows[0].body, message.body);
    assert.deepEqual(
      Buffer.from(await (await call(media, a.cookie)).response.arrayBuffer()),
      blob,
    );
    await call("notifications", a.cookie);
    await call("groups", a.cookie, {});
    await call("groups", a.cookie);
    await call("auth/logout", a.cookie, {});
    await call("profile", a.cookie, undefined, 401);
  } finally {
    if (stop) docker("start", target);
  }
  if (stop) await new Promise((resolve) => setTimeout(resolve, 9000));
  const login = await call("auth/login", "", {
    email: a.email,
    password: a.password,
  });
  const cookie = login.response.headers.getSetCookie()[0].split(";")[0];
  seen.clear();
  for (let i = 0; i < 12 && seen.size < 2; i++) {
    await call("profile", cookie);
  }
  assert.equal(seen.size, 2);
  await call("auth/logout", cookie, {});
  await call("auth/logout", b.cookie, {});
  console.log({
    replicas: [...seen],
    failover: stop,
    session: true,
    media: true,
    replay: true,
    stream: true,
  });
}
check().catch((e) => {
  console.error(e instanceof Error ? e.message : "failed");
  process.exitCode = 1;
});
