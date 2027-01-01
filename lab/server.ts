import {
  createServer,
  request,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { compare, finance, report } from "./models";
import { profiles, counters } from "./scenarios";
import { weights } from "../apps/api/ranking";
import { productNames } from "../packages/contracts/analytics";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { z } from "zod";
import {
  active,
  busy,
  bootstrap,
  change,
  identity,
  prepared,
  verify,
} from "./scenarios";
import { actor, scenario, scenarios, origin, settings } from "./config";
import {
  initReview,
  save,
  records,
  restore,
  snapshot,
  kinds,
  states,
  statuses,
} from "./review";
const { key } = settings(process.env);
const session = createHmac("sha256", key).update("local-session").digest("hex");
const api = "http://127.0.0.1:4000/api/";
const pages = new Map([
  ["/lab/", "index.html"],
  ["/lab/boot.js", "boot.js"],
  ["/lab/app.js", "app.js"],
  ["/lab/style.css", "style.css"],
  ["/lab/registry.js", "registry.js"],
  ["/lab/tools.js", "tools.js"],
]);
function cookie(req: IncomingMessage, k: string) {
  return req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(k + "="))
    ?.slice(k.length + 1);
}
function proxy(req: IncomingMessage, res: ServerResponse) {
  if (!active || busy) {
    res.writeHead(503).end("Откройте сценарий в Product Lab");
    return;
  }
  const name = "lab_" + active;
  const isApi = req.url?.startsWith("/api/");
  const upstream = request(
    {
      hostname: isApi ? "127.0.0.1" : "web",
      port: isApi ? 4000 : 3000,
      path: req.url,
      method: req.method,
      headers: {
        host: "127.0.0.1:3099",
        accept: req.headers.accept ?? "*/*",
        cookie: "rm=" + (cookie(req, name) ?? ""),
        ...Object.fromEntries(
          [
            "origin",
            "content-type",
            "content-length",
            "x-roommate",
            "rsc",
            "next-router-state-tree",
            "next-router-prefetch",
            "next-url",
            "last-event-id",
          ]
            .filter((k) => req.headers[k])
            .map((k) => [k, req.headers[k]]),
        ),
      },
    },
    (r) => {
      const headers = { ...r.headers };
      if (headers["set-cookie"])
        headers["set-cookie"] = headers["set-cookie"]
          .filter((v) => v.startsWith("rm="))
          .map((v) => name + v.slice(2));
      res.writeHead(r.statusCode ?? 502, headers);
      r.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}
async function handle(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, d: unknown) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(d));
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const path = req.url ?? "";
  if (path === "/lab/live") return send(200, { ok: true });
  if (
    req.headers.host !== "127.0.0.1:3099" ||
    !/^\/(?![/\\])/.test(path) ||
    !["GET", "POST", "HEAD"].includes(req.method ?? "") ||
    (req.method === "POST" && req.headers.origin !== origin)
  )
    return send(403, {});
  const authorized = cookie(req, "lab_auth") === session;
  if (!path.startsWith("/lab/")) {
    if (!authorized) return send(401, {});
    return proxy(req, res);
  }
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'",
  );
  const file = pages.get(path);
  if (
    file &&
    !authorized &&
    !["index.html", "boot.js", "style.css"].includes(file)
  )
    return send(401, {});
  if (file && req.method === "GET") {
    res.setHeader(
      "Content-Type",
      (file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".css")
          ? "text/css"
          : "text/html") + "; charset=utf-8",
    );
    return res.end(readFileSync("lab/public/" + file));
  }
  if (
    req.method !== "POST" ||
    req.headers["x-product-lab"] !== "1" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return send(403, {});
  if (!authorized && path !== "/lab/login") return send(401, {});
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 8 * 1024 * 1024) return send(413, {});
    chunks.push(part);
  }
  const input: unknown = JSON.parse(Buffer.concat(chunks).toString());
  if (path === "/lab/login") {
    if (z.strictObject({ key: z.string() }).parse(input).key !== key)
      return send(403, {});
    res.setHeader(
      "Set-Cookie",
      "lab_auth=" +
        session +
        "; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200",
    );
    return send(200, { ok: true });
  }
  await identity();
  switch (path) {
    case "/lab/logout":
      res.setHeader(
        "Set-Cookie",
        "lab_auth=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict",
      );
      return send(200, {});
    case "/lab/state": {
      const probe = async (url: string) =>
        fetch(url, { signal: AbortSignal.timeout(2500) })
          .then((r) => r.ok)
          .catch(() => false);
      const [web, ready] = await Promise.all([
        probe("http://web:3000/"),
        probe(api + "v1/health/ready"),
      ]);
      const questions = readFileSync("FUNCTIONAL_REVIEW.md", "utf8")
        .split(/\r?\n/)
        .filter((s) => /^\d+\. /.test(s))
        .slice(0, 10);
      return send(200, {
        version: process.env.LAB_VERSION,
        questions,
        ready,
        web,
        active,
        busy,
        prepared: await prepared(),
        scenarios: scenarios.map(([id, title, path, users, expected]) => ({
          id,
          title,
          path,
          expected,
          actors: users.split(" ").map((u) => actor(id, u)),
        })),
        records: await records(),
        kinds,
        statuses,
        states,
      });
    }
    case "/lab/scenario": {
      const { id, op, confirm } = z
        .strictObject({
          id: z.string(),
          op: z.enum(["prepare", "reset", "clear", "check"]),
          confirm: z.string().optional(),
        })
        .parse(input);
      return send(
        200,
        op === "check"
          ? await verify(scenario(id)[0])
          : await change(id, op, confirm),
      );
    }
    case "/lab/enter": {
      const { id, login } = z
        .strictObject({ id: z.string(), login: z.string() })
        .parse(input);
      const user = actor(id, login);
      if (active !== id || busy) return send(409, {});
      const r = await fetch(api + "v1/auth/login", {
        method: "POST",
        headers: {
          origin,
          "x-roommate": "1",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          email: login + "@room.test",
          password: "Roommate!2026",
        }),
        signal: AbortSignal.timeout(10000),
      });
      const token = r.headers.getSetCookie().find((s) => s.startsWith("rm="));
      if (!r.ok || !token || active !== id || busy) return send(409, {});
      res.setHeader("Set-Cookie", "lab_" + id + token.slice(2));
      return send(200, { path: "/" + user.path });
    }
    case "/lab/counters":
      return send(200, await counters());
    case "/lab/profiles":
      return send(200, {
        profiles: (await profiles()).map((x) => x.profile),
        weights,
      });
    case "/lab/match":
      return send(200, compare(input));
    case "/lab/finance":
      return send(200, finance(input));
    case "/lab/funnel":
      return send(200, await report(input));
    case "/lab/events":
      return send(200, productNames);
    case "/lab/save":
      return send(200, await save(input));
    case "/lab/backup":
      return send(200, await snapshot());
    case "/lab/preview":
    case "/lab/restore":
      return send(200, await restore(input, path === "/lab/restore"));
    default:
      return send(404, {});
  }
}
async function boot() {
  await bootstrap();
  await initReview();
  const rows = await prepared();
  if (rows[0]) await change(rows[0].id, "prepare");
  createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (!res.headersSent)
        res.writeHead(
          e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 409,
        );
      res.end();
    });
  }).listen(3099, "0.0.0.0");
}
boot().catch(() => {
  console.error("Lab startup failed. Check isolated DB, template and markers.");
  process.exit(1);
});
