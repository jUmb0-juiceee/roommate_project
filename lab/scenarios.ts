import { populate } from "./fixtures";
import { Prisma, PrismaClient } from "@prisma/client";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
import { sql, db, one } from "../apps/api/db";
import { origin, scenario, settings, type Scenario } from "./config";
const config = settings(process.env);
const client = (name: string) =>
  new PrismaClient({ datasourceUrl: config.base + name });
const identifiers: Record<Scenario, Prisma.Sql> = {
  start: sql`room_lab_start`,
  match: sql`room_lab_match`,
  chat: sql`room_lab_chat`,
  pair: sql`room_lab_pair`,
  rent: sql`room_lab_rent`,
  external: sql`room_lab_external`,
  visit: sql`room_lab_visit`,
  move: sql`room_lab_move`,
  home: sql`room_lab_home`,
  period: sql`room_lab_period`,
  deposit: sql`room_lab_deposit`,
  routine: sql`room_lab_routine`,
  support: sql`room_lab_support`,
  privacy: sql`room_lab_privacy`,
  draft: sql`room_lab_draft`,
  sessions: sql`room_lab_sessions`,
  candidates: sql`room_lab_candidates`,
  blocked: sql`room_lab_blocked`,
  thread: sql`room_lab_thread`,
  invite: sql`room_lab_invite`,
  joined: sql`room_lab_joined`,
  complaint: sql`room_lab_complaint`,
  split: sql`room_lab_split`,
  settled: sql`room_lab_settled`,
  complete: sql`room_lab_complete`,
  scheduled: sql`room_lab_scheduled`,
};
export async function identity() {
  const r = await one<{ ok: boolean }>(
    sql`select current_database()='room_lab' and current_user='lab_control' and cluster_id=(select system_identifier from pg_control_system()) ok from lab_identity where id='roommate-lab-v1'`,
  );
  if (!r.ok) throw Error("Wrong cluster");
}
export async function bootstrap() {
  await identity();
  const env = {
    APP_ENV: "development",
    DEMO_MODE: "true",
    DATABASE_URL: config.base + "room_demo",
    PATH: process.env.PATH,
    HOME: "/home/node",
  };
  for (const cmd of [
    ["prisma", "migrate", "deploy"],
    ["tsx", "prisma/seed.ts"],
  ])
    execFileSync("pnpm", ["exec", ...cmd], {
      env,
      stdio: "ignore",
      timeout: 120000,
    });
  const base = client("room_demo");
  try {
    await base.$executeRaw(
      sql`create table if not exists lab_tag(id text primary key)`,
    );
    await base.$executeRaw(
      sql`grant select,insert,update,delete on all tables in schema public to lab_runtime`,
    );
    await base.$executeRaw(
      sql`grant usage,select on all sequences in schema public to lab_runtime`,
    );
    await base.$executeRaw(
      sql`revoke all on lab_tag,_prisma_migrations from lab_runtime`,
    );
  } finally {
    await base.$disconnect();
  }
}
export const prepared = () =>
  db.$queryRaw<{ id: string; created: Date; version: number }[]>(
    sql`select * from prepared order by created desc`,
  );
async function target<T>(id: Scenario, fn: (p: PrismaClient) => Promise<T>) {
  scenario(id);
  const p = client("room_lab_" + id);
  try {
    return await fn(p);
  } finally {
    await p.$disconnect();
  }
}
export async function verify(id: Scenario) {
  await identity();
  return target(id, async (p) => {
    const [m] = await p.$queryRaw<{ valid: boolean }[]>(
      sql`select current_database()=${"room_lab_" + id} and exists(select from lab_tag where id=${id}) valid`,
    );
    if (!m.valid) throw Error("Invalid marker");
    const accounts = scenario(id)[3]
      .split(" ")
      .map((s) => s + "@room.test");
    const [facts] = await p.$queryRaw<
      { ok: boolean; accounts: number; expenses: number; migrations: number }[]
    >(sql`select
 (select count(*)::int from account where email=any(${accounts}::text[]) and status='active' and role=case email when 'admin@room.test' then 'admin' when 'moderator@room.test' then 'moderator' else 'user' end) accounts,
 (select count(*)::int from work_item where kind='Расходы') expenses,
 (select count(*)::int from _prisma_migrations where finished_at is not null) migrations,
 (not exists(select from team t where not exists(select from member m where m.gid=t.id and m.uid=t.leader))
 and not exists(select from work_item where kind='Расходы' and (cardinality(participants)=0 or (shares is not null and (cardinality(shares)<>cardinality(participants) or (select sum(x) from unnest(shares)x)<>amount))))
 and not exists(select from repayment r join tenure t on t.id=r.period where r.sender=r.recipient or r.amount<=0 or not(array[r.sender,r.recipient]<@t.people))
 and case ${id}::text
 when 'match' then exists(select from interest i join account a on a.id=i.src join account b on b.id=i.dst where a.email='max@room.test' and b.email='anna@room.test' and i.kind='like')
 when 'chat' then exists(select from message where cid='aaaa0000-0000-4000-8000-000000000330' and not removed)
 when 'pair' then exists(select from team where cardinality(recruiting)=2)
 when 'rent' then exists(select from listing where state='Опубликовано' and expires>now())
 when 'external' then exists(select from saved where url is not null)
 when 'visit' then exists(select from request where submitted and state='Отправлена')
 when 'move' then exists(select from work_item where title='Заказать машину')
 when 'home' then exists(select from work_item where title='Интернет' and amount=95000)
 when 'period' then exists(select from repayment r join tenure t on t.id=r.period where t.ended is not null and r.state='Получено')
 when 'deposit' then exists(select from bond_event where state='Принято' and (select sum(x) from unnest(shares)x)=300000)
 when 'routine' then exists(select from routine where kind='Расходы')
 when 'support' then exists(select from feedback)
 when 'draft' then exists(select from account where email='newbie@room.test' and state='Черновик')
 when 'sessions' then (select count(*) from session s join account a on a.id=s.uid where a.email='anna@room.test' and expires>now())>=2
 when 'candidates' then exists(select from candidate) and exists(select from interest where kind='skip')
 when 'blocked' then exists(select from blocked)
 when 'thread' then (select count(*) from message where cid='aaaa0000-0000-4000-8000-000000000330')=3 and exists(select from reaction)
 when 'invite' then exists(select from invite where expires>now())
 when 'joined' then exists(select from member m join account a on a.id=m.uid where a.email='max@room.test')
 when 'complaint' then exists(select from report)
 when 'split' then (select count(distinct method) from work_item where title like 'Доли · %')=3
 when 'settled' then exists(select from repayment where amount=47500 and state='Получено')
 when 'complete' then exists(select from account where email='newbie@room.test' and state='Активна' and (profile->'hidden') ? 'social')
 when 'scheduled' then exists(select from request where state='Просмотр подтверждён')
 when 'privacy' then exists(select from account where email='owner@room.test' and state='Пауза')
 else exists(select from account where email='ira@room.test' and state='Активна') end) ok`);
    return {
      ...facts,
      ok:
        facts.ok &&
        facts.accounts === accounts.length &&
        facts.migrations >= 28,
    };
  });
}
let child: ChildProcess | undefined;
export let active: Scenario | undefined;
export let busy = false;
async function halt() {
  active = undefined;
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const timer = setTimeout(() => child?.kill("SIGKILL"), 6000);
    await exited;
    clearTimeout(timer);
  }
  child = undefined;
}
process.on("SIGTERM", () => {
  void halt().finally(() => process.exit());
});
const dir = (id: Scenario) => "/app/media/" + id;
async function launch(id: Scenario) {
  await mkdir(dir(id), { recursive: true });
  child = spawn(process.execPath, ["/app/dist/apps/api/main.js"], {
    cwd: dir(id),
    stdio: "ignore",
    env: {
      APP_ENV: "development",
      DATABASE_URL:
        "postgresql://lab_runtime:" +
        config.runtime +
        "@db:5432/room_lab_" +
        id,
      ORIGIN: origin,
      DEMO_MODE: "false",
      PRODUCT_ANALYTICS: "true",
      PATH: process.env.PATH,
      HOME: "/home/node",
    },
  });
  child.once("exit", () => {
    active = undefined;
  });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    const res = await fetch("http://127.0.0.1:4000/api/v1/health/ready", {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (res?.ok) {
      active = id;
      return;
    }
    await delay(250);
  }
  await halt();
  throw Error("API failed to start");
}
export async function change(
  input: string,
  op: "prepare" | "reset" | "clear",
  confirmation?: string,
) {
  const [id] = scenario(input);
  if (busy) throw Error("Busy");
  busy = true;
  try {
    await identity();
    const record = (await prepared()).find((x) => x.id === id);
    const name = identifiers[id];
    if (record) await verify(id);
    if (op !== "prepare") {
      if (
        !record ||
        confirmation !== [op, id, record.created.toISOString()].join(":")
      )
        throw Error("Confirmation required");
      if (active === id) await halt();
      await db.$executeRaw(sql`drop database ${name}`);
      await db.$executeRaw(sql`delete from prepared where id=${id}`);
      await rm(dir(id), { recursive: true, force: true });
      if (op === "clear") return { cleared: true };
    }
    if (!record || op === "reset") {
      await db.$executeRaw(sql`create database ${name} template room_demo`);
      await target(id, async (p) => {
        await p.$executeRaw(sql`insert into lab_tag values(${id})`);
        await p.$executeRaw(
          sql`grant connect on database ${name} to lab_runtime`,
        );
      });
      await db.$executeRaw(
        sql`insert into prepared(id,version) values(${id},1)`,
      );
    }

    if (active !== id) {
      await halt();
      await launch(id);
    }
    if (!record || op === "reset") {
      try {
        await populate(id);
      } catch (error) {
        console.error(
          "Scenario failed",
          id,
          error instanceof Error && /^[a-z/]+$/.test(error.message)
            ? error.message
            : "unknown",
        );
        throw error;
      }
    }
    const facts = await verify(id);
    return facts;
  } finally {
    busy = false;
  }
}
export async function profiles() {
  await identity();
  const p = client("room_demo");
  try {
    return await p.$queryRaw<{ profile: unknown }[]>(
      sql`select profile from account where state='Активна' and email like '%@room.test' order by id limit 40`,
    );
  } finally {
    await p.$disconnect();
  }
}
export async function counters() {
  await identity();
  const rows = [] as { id: string; name: string; n: number }[];
  for (const { id } of await prepared()) {
    const [safe] = scenario(id);
    const data = await target(safe, (p) =>
      p.$queryRaw<{ name: string; n: number }[]>(
        sql`select name,count(*)::int n from product_event where environment='development' group by name`,
      ),
    );
    rows.push(...data.map((x) => ({ ...x, id: safe })));
  }
  return rows;
}
