import { spawn } from "node:child_process";
import {
  mkdirSync,
  writeFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
const root = "http://127.0.0.1:3099/lab/";
mkdirSync("test-results", { recursive: true });
const profile = mkdtempSync(resolve("test-results/lab-browser-"));
const edge = spawn(
  process.env.LAB_BROWSER ||
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  [
    "--headless=new",
    "--disable-gpu",
    "--disable-background-networking",
    "--no-first-run",
    "--user-data-dir=" + profile,
    "--remote-debugging-port=0",
    "about:blank",
  ],
  { windowsHide: true, stdio: "ignore" },
);
let socket;
try {
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await delay(150);
    try {
      port = Number(
        readFileSync(profile + "/DevToolsActivePort", "utf8").split("\n")[0],
      );
    } catch {
      continue;
    }
  }
  assert(port);
  const pages = await (
    await fetch("http://127.0.0.1:" + port + "/json/list")
  ).json();
  socket = new WebSocket(
    pages.find((p) => p.type === "page").webSocketDebuggerUrl,
  );
  let counter = 0;
  const pending = new Map(),
    errors = [];
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) pending.get(msg.id)?.(msg);
    if (msg.method === "Runtime.exceptionThrown")
      errors.push(msg.params.exceptionDetails.text);
  };
  await new Promise((ok, no) => {
    socket.onopen = ok;
    socket.onerror = no;
  });
  const call = (method, params = {}) =>
    new Promise((ok, no) => {
      const id = ++counter;
      const timeout = setTimeout(
        () => no(Error("CDP timeout " + method)),
        15000,
      );
      pending.set(id, (x) => {
        clearTimeout(timeout);
        pending.delete(id);
        if (x.error) no(Error(method));
        else ok(x.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const js = async (expression) => {
    const r = await call("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails)
      throw Error(
        r.exceptionDetails.exception?.description?.slice(0, 100) ||
          "Evaluation failed",
      );
    return r.result.value;
  };
  const wait = async (q) => {
    for (let i = 0; i < 90; i++) {
      await delay(200);
      if (await js(q)) return;
    }
    throw Error(
      "Timeout " +
        q +
        " " +
        (await js(
          "document.querySelector('#toast')?.textContent?.slice(0,100)",
        )),
    );
  };
  const click = (s) =>
    js("document.querySelector(" + JSON.stringify(s) + ").click()");
  const screen = async (width, height = 920) =>
    call("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  const goto = async (slug) => {
    await js("location.hash=" + JSON.stringify(slug));
    await delay(350);
  };
  const shot = async (label) => {
    const r = await call("Page.captureScreenshot", { format: "png" });
    writeFileSync(
      "test-results/lab-" + label + ".png",
      Buffer.from(r.data, "base64"),
    );
  };
  await call("Runtime.enable");
  await screen(1366);
  await call("Page.navigate", { url: root + "#key=" + process.env.LAB_KEY });
  await wait("!!document.querySelector('.hero')");
  const captures = process.argv.includes("--capture");
  if (captures) await shot("overview");
  console.log("Overview OK");
  await goto("catalog");
  await js(
    "document.querySelector('[name=q]').value='совместимость';document.querySelector('[name=q]').dispatchEvent(new Event('input',{bubbles:true}))",
  );
  await click('#results [href="#feature/matching"]');
  await wait("!!document.querySelector('[name=verdict]')");
  await click('[data-action="note:matching"]');
  await wait("document.querySelector('dialog').open");
  await click("[data-action=close]");
  console.log("Catalog OK");
  if (process.argv.includes("--exercise")) {
    assert.equal(
      await js("document.querySelector('[name=verdict]').selectedIndex"),
      0,
    );
    const run = process.env.LAB_QA;
    assert.match(run, /^[a-f0-9]{32}$/);
    const set = (selector, value) =>
      js(
        "document.querySelector(" +
          JSON.stringify(selector) +
          ").value=" +
          JSON.stringify(value),
      );
    await set("[name=verdict]", "В процессе изучения");
    await click("[data-action=verdict]");
    await wait(
      "!!document.querySelector('article small') && document.querySelector('#toast').textContent.includes('Статус')",
    );
    await click('[data-action="note:matching"]');
    await set("#edit [name=title]", run);
    await set("#edit [name=body]", "Проверка <script>alert(1)</script>");
    await js("document.querySelector('#edit').requestSubmit()");
    await wait("!!document.querySelector('.pick')");
    await click(".pick");
    await click("[data-action=brief]");
    await wait(
      "document.querySelector('dialog textarea')?.value.includes('" +
        run +
        "')",
    );
    await click("[data-action=close]");
    await click('[data-action^="edit:"]');
    await set("#edit [name=reason]", "Проверка истории");
    await js("document.querySelector('#edit').requestSubmit()");
    await wait("!document.querySelector('dialog').open");
    console.log("Review and Codex export OK");
    await goto("demo/match");
    await js("window.open=()=>null");
    await click('[data-action="login:anna"]');
    await wait(
      "location.pathname==='/people' && !!document.querySelector('article')",
    );
    console.log("Roommate /people OK");
    await call("Page.navigate", { url: root + "#matching" });
    await wait("!!document.querySelector('#out table')");
  }
  await goto("matching");
  await wait("!!document.querySelector('#out table')");
  await js("document.querySelector('#wbudget').value=0");
  await click("#calc");
  await wait("!document.querySelector('#calc').disabled");
  console.log("Matching OK");
  await goto("finance");
  await wait("!!document.querySelector('#settle0')");
  await click("#settle0");
  await wait("!document.querySelector('#settle0')");
  console.log("Finance OK");
  await goto("analytics");
  await wait("!!document.querySelector('#funnel table')");
  assert.equal(
    await js(
      "document.querySelector('#funnel tbody td:nth-child(3)').textContent",
    ),
    "24",
  );
  console.log("Funnel OK");
  await goto("dev");
  await wait("document.querySelectorAll('#ops details').length>=165");
  for (const width of [320, 390, 768, 1440, 1920]) {
    await screen(width);
    for (const slug of [
      "home",
      "catalog",
      "review",
      "matching",
      "finance",
      "analytics",
      "dev",
      "demo/home",
    ]) {
      await goto(slug);
      assert.equal(
        await js("document.documentElement.scrollWidth <= innerWidth"),
        true,
        slug + " overflow " + width,
      );
      if (captures && width === 390 && slug === "home") await shot("mobile");
    }
    console.log(width, "ok");
  }
  if (process.argv.includes("--scenarios")) {
    const scenarios = await js(
      `fetch('/lab/state',{method:'POST',headers:{'x-product-lab':'1','Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(r=>r.scenarios)`,
    );
    assert(scenarios.length >= 26);
    for (const s of scenarios) {
      await call("Page.navigate", { url: root + "#demo/" + s.id });
      await wait(
        `!!document.querySelector('[data-action="login:${s.actors[0].login}"]')`,
      );
      await js("window.open=()=>null");
      await click('[data-action^="login:"]');
      const path = "/" + s.actors[0].path.split("?")[0];
      await wait(
        "location.pathname===" +
          JSON.stringify(path) +
          " && document.readyState==='complete' && document.body.innerText.length>60",
      );
      assert(await js("fetch('/api/v1/auth/me').then(r=>r.ok)"), s.id);
      assert(
        !(await js(
          "/Internal Server Error|Application error|This page could not be found/.test(document.body.innerText)",
        )),
        s.id,
      );
      console.log(s.id, path, "OK");
    }
  }
  assert.deepEqual(errors, []);
  console.log("Browser OK");
} finally {
  socket?.close();
  edge.kill();
  await delay(1200);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    console.warn("Browser profile still locked");
  }
}
