import { PrismaClient, Prisma } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { AsyncLocalStorage } from "node:async_hooks";
import { HttpException } from "@nestjs/common";
export const db = new PrismaClient();
type Rollback = () => Promise<void>;
const local = new AsyncLocalStorage<{
  tx: Prisma.TransactionClient;
  rollback: Rollback[];
  committed: Array<() => Promise<void>>;
}>();
export function afterCommit(effect: () => Promise<void>) {
  const ctx = local.getStore();
  if (!ctx) throw Error("No active transaction");
  ctx.committed.push(effect);
}
export function onRollback(fn: Rollback) {
  const ctx = local.getStore();
  if (!ctx) throw Error("No active transaction");
  ctx.rollback.push(fn);
}
export const sql = Prisma.sql;
export type Row = Record<string, any>;
export let queryCount = 0;
export function query<T = Row>(s: Prisma.Sql) {
  queryCount++;
  return (local.getStore()?.tx ?? db).$queryRaw<T[]>(s);
}
export async function first<T = Row>(s: Prisma.Sql) {
  return (await query<T>(s))[0];
}
export async function one<T = Row>(s: Prisma.Sql) {
  return (await first<T>(s)) ?? fail("Запись недоступна", 404);
}
export function fail(message = "Действие недоступно", status = 409): never {
  throw new HttpException(message, status);
}
export function check(
  value: unknown,
  message?: string,
  status?: number,
): asserts value {
  if (!value) fail(message, status);
}
export async function atomic<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    const rollback: Rollback[] = [];
    const committed: Array<() => Promise<void>> = [];
    let result: T;
    try {
      result = await db.$transaction(
        (tx) => local.run({ tx, rollback, committed }, fn),
        {
          isolationLevel: "Serializable",
          timeout: 15000,
        },
      );
    } catch (e) {
      for (const cleanup of rollback.reverse())
        await cleanup().catch(() =>
          console.error(JSON.stringify({ event: "rollback_cleanup_failed" })),
        );
      if (!(e instanceof Prisma.PrismaClientKnownRequestError)) throw e;
      if (
        i < 4 &&
        (e.code === "P2034" ||
          ["40001", "40P01"].includes(String(e.meta?.code)))
      ) {
        await delay((8 + Math.random() * 16) * 2 ** i);
        continue;
      }
      if (e.meta?.code === "23505") fail("Такая запись уже существует");
      throw e;
    }
    // Outside the retry block: a telemetry failure can never replay a committed command.
    for (const effect of committed) {
      try {
        await effect();
      } catch {
        console.error(JSON.stringify({ event: "post_commit_failed" }));
      }
    }
    return result;
  }
}
export async function notify(ids: string[], body: string, path: string) {
  const category = path.startsWith("/people")
    ? "Интересы"
    : path.startsWith("/messages")
      ? "Сообщения"
      : path.startsWith("/group")
        ? "Группа"
        : path.startsWith("/applications")
          ? "Заявки"
          : "";
  for (const uid of new Set(ids))
    await query(
      sql`insert into notice(uid,body,path) select id,${body},${path} from account where id=${uid} and not (${category}=any(muted))`,
    );
}
