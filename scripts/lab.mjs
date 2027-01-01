import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
const command = process.argv[2];
if (
  !["up", "status", "open", "stop", "check", "browser"].includes(command) ||
  process.env.APP_ENV === "production"
)
  throw Error("Local lab only");
const path = ".local-backups/lab.keys";
const gen = () => randomBytes(32).toString("hex");
if (!existsSync(path) && command === "up") {
  mkdirSync(".local-backups", { recursive: true });
  writeFileSync(path, [gen(), gen()].join(":"), { flag: "wx", mode: 0o600 });
}
if (!existsSync(path)) throw Error("Сначала pnpm lab:up");
const [LAB_KEY, LAB_DB_KEY] = readFileSync(path, "utf8").split(":");
if (![LAB_KEY, LAB_DB_KEY].every((v) => /^[a-f0-9]{64}$/.test(v)))
  throw Error("Invalid lab key file");
const env = {
  ...process.env,
  LAB_KEY,
  LAB_DB_KEY,
  LAB_RUNTIME: (await import("node:crypto"))
    .createHmac("sha256", LAB_DB_KEY)
    .update("runtime")
    .digest("hex"),
  LAB_VERSION: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
};
const run = (...args) =>
  execFileSync(
    "docker",
    ["compose", "-p", "roommate-lab", "-f", "compose.lab.yaml", ...args],
    { env, stdio: "inherit" },
  );
if (command === "up") {
  try {
    execFileSync("docker", ["image", "inspect", "roommate-local"], {
      stdio: "ignore",
    });
  } catch {
    execFileSync("docker", ["compose", "build", "api"], { stdio: "inherit" });
  }
  run("up", "-d", "--wait");
}
if (command === "stop") run("stop");
if (command === "status") run("ps");
if (command === "check")
  execFileSync(process.execPath, ["lab/smoke.mjs"], { env, stdio: "inherit" });
if (!process.env.CI && ["up", "open"].includes(command))
  console.log(
    "Личная ссылка для входа. Не передавайте её другим людям.\nhttp://127.0.0.1:3099/lab/#key=" +
      LAB_KEY,
  );

if (command === "browser")
  execFileSync(process.execPath, ["lab/browser.mjs"], {
    env,
    stdio: "inherit",
  });
