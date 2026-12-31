import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  openSync,
  closeSync,
  writeFileSync,
  createReadStream,
  statSync,
} from "node:fs";
import { join } from "node:path";
const start = Date.now();
function docker(args, { input, output } = {}) {
  const fd = input
    ? openSync(input, "r")
    : output
      ? openSync(output, "wx", 0o600)
      : undefined;
  try {
    const result = spawnSync("docker", args, {
      stdio: [input ? fd : "ignore", output ? fd : "pipe", "inherit"],
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (result.status !== 0) throw Error("Docker operation failed");
    return result.stdout?.toString("utf8").trim();
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
const pg = (...args) => ["compose", "exec", "-T", "postgres", ...args];
const select = (name, statement) =>
  docker(
    pg(
      "psql",
      "-X",
      "-U",
      "room",
      name,
      "-v",
      "ON_ERROR_STOP=1",
      "-Atc",
      statement,
    ),
  );
const manifest = (volume) =>
  docker([
    "run",
    "--rm",
    "--network",
    "none",
    "-v",
    volume + ":/snapshot:ro",
    "--entrypoint",
    "sh",
    "roommate-local",
    "-c",
    "cd /snapshot && find . -type f -exec sha256sum {} + | LC_ALL=C sort",
  ]);
const stamp = () =>
  new Date().toISOString().replace(/[-:.]/g, "") +
  "-" +
  randomUUID().slice(0, 8);
const source = "room_demo";
const tables = [
  "account",
  "listing",
  "team",
  "member",
  "tenure",
  "message",
  "work_item",
  "repayment",
  "bond",
  "bond_event",
  "routine",
  "occurrence",
  "request",
  "asset",
  "saved",
];
function fingerprint(name) {
  return select(
    name,
    tables
      .map(
        (t) =>
          "select '" +
          t +
          "',count(*),coalesce(md5(string_agg(md5(row_to_json(r)::text),'' order by md5(row_to_json(r)::text))),'') from " +
          t +
          " r",
      )
      .join(" union all "),
  );
}
async function digest(file) {
  if (!statSync(file).size) throw Error("Empty archive");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
const [action, folder] = process.argv.slice(2);
const save = action === "backup";
if (
  !save &&
  (action !== "restore" || !/^\d{8}T\d{9}Z-[a-f0-9]{8}$/.test(folder))
)
  throw Error("backup | restore <snapshot-id>");
const key = save ? stamp() : folder;
const root = join(".local-backups", key),
  dump = join(root, "database.dump"),
  tar = join(root, "media.tar"),
  meta = join(root, "manifest.json");
if (save) {
  if (
    docker(["compose", "ps", "--status", "running", "-q", "api"]) ||
    select(
      source,
      "select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and backend_type='client backend'",
    ) !== "0"
  )
    throw Error("Stop demo writers first");
  const container = docker(["compose", "ps", "-aq", "api"]);
  if (!container) throw Error("Expected stopped Compose API container");
  const volume = docker([
    "inspect",
    "--format",
    '{{range .Mounts}}{{if eq .Destination "/app/media"}}{{.Name}}{{end}}{{end}}',
    container,
  ]);
  if (!volume?.endsWith("_media")) throw Error("Unexpected media mount");
  mkdirSync(root, { mode: 0o700, recursive: true });
  const rows = fingerprint(source),
    files = manifest(volume);
  docker(pg("pg_dump", "-U", "room", "-Fc", source), { output: dump });
  docker(
    [
      "run",
      "--rm",
      "--network",
      "none",
      "-v",
      volume + ":/snapshot:ro",
      "--entrypoint",
      "tar",
      "roommate-local",
      "-C",
      "/snapshot",
      "-cf",
      "-",
      ".",
    ],
    { output: tar },
  );
  if (fingerprint(source) !== rows || files !== manifest(volume))
    throw Error("Data changed during snapshot");
  const schema = select(
    source,
    "select migration_name from _prisma_migrations where finished_at is not null order by migration_name",
  );
  writeFileSync(
    meta,
    JSON.stringify(
      {
        created: new Date().toISOString(),
        schema,
        rows,
        files,
        dbHash: await digest(dump),
        mediaHash: await digest(tar),
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  console.log(key);
} else {
  const saved = JSON.parse(readFileSync(meta, "utf8"));
  if (
    saved.dbHash !== (await digest(dump)) ||
    saved.mediaHash !== (await digest(tar))
  )
    throw Error("Checksum mismatch");
  const name = "room_recovery_" + randomUUID().replaceAll("-", "").slice(0, 16),
    volume = name + "_media";
  docker(pg("createdb", "-U", "room", name));
  docker(pg("pg_restore", "-U", "room", "--exit-on-error", "-d", name), {
    input: dump,
  });
  docker(["volume", "create", volume]);
  docker(
    [
      "run",
      "--rm",
      "-i",
      "--network",
      "none",
      "--user",
      "0:0",
      "-v",
      volume + ":/snapshot",
      "--entrypoint",
      "tar",
      "roommate-local",
      "-C",
      "/snapshot",
      "-xpf",
      "-",
    ],
    { input: tar },
  );
  const files = manifest(volume);
  if (
    saved.rows !== fingerprint(name) ||
    files !== saved.files ||
    saved.schema !==
      select(
        name,
        "select migration_name from _prisma_migrations where finished_at is not null order by migration_name",
      )
  )
    throw Error("Restored data mismatch");
  const ids = select(name, "select id from asset").split("\n").filter(Boolean);
  if (ids.some((id) => !files.includes("./" + id)))
    throw Error("Missing asset");
  console.log(
    JSON.stringify({
      name,
      volume,
      assets: ids.length,
      tables: tables.length,
      ms: Date.now() - start,
    }),
  );
}
