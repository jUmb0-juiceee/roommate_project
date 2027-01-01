import { z } from "zod";
import { randomUUID } from "node:crypto";
import { atomic, sql, query, one } from "../apps/api/db";
export const statuses = [
  "Не изучено",
  "В процессе изучения",
  "Изучено",
  "Устраивает",
  "Требует изменений",
  "Требует обсуждения",
  "Требует редизайна",
  "Предложено к удалению",
  "Отложено",
  "Готово к согласованию",
  "Утверждено",
] as const;
export const kinds = [
  "Ошибка",
  "Функциональность",
  "Правило",
  "Идея",
  "Вопрос",
  "Дизайн",
  "UX",
  "Аналитика",
  "Безопасность",
  "Технический долг",
  "Удаление",
  "Решение",
  "Задача",
  "Эксперимент",
  "Метрика",
  "Ревизия",
] as const;
export const states = [
  "Открыто",
  "Обсуждается",
  "Принято",
  "В работе",
  "Проверить",
  "Закрыто",
  "Архив",
] as const;
const note = z.string().max(6000);
const fields = z
  .strictObject({
    feature: z.string().regex(/^[a-z][a-z0-9-]{0,60}$/),
    kind: z.enum(kinds),
    title: z.string().trim().min(1).max(200),
    body: note.default(""),
    subject: note.default(""),
    journey: note.default(""),
    rule: note.default(""),
    event: note.default(""),
    priority: z.enum(["P0", "P1", "P2", "P3"]).default("P2"),
    status: z.enum(states).default("Открыто"),
    verdict: z.enum(statuses).optional(),
    options: note.default(""),
    decision: note.default(""),
    reason: note.default(""),
    impact: note.default(""),
    acceptance: note.default(""),
    dependencies: note.default(""),
    actual: note.default(""),
    task: note.default(""),
    page: note.default(""),
  })
  .refine((row) => (row.kind === "Ревизия") === !!row.verdict);
export const entry = fields.safeExtend({
  id: z.uuid(),
  revision: z.int().min(1),
  created: z.iso.datetime(),
  updated: z.iso.datetime(),
  version: z.string().max(64),
});
export type Entry = z.output<typeof entry>;
export const backup = z
  .strictObject({
    schema: z.literal(1),
    records: z.array(entry).max(5000),
    history: z.array(entry).max(50000),
  })
  .refine((b) => {
    const ids = new Map(b.records.map((r) => [r.id, r.revision]));
    return (
      ids.size === b.records.length &&
      new Set(b.history.map((r) => r.id + ":" + r.revision)).size ===
        b.history.length &&
      b.history.every((r) => r.revision < (ids.get(r.id) ?? 0))
    );
  });
export async function records() {
  return (
    await query<{ data: Entry }>(
      sql`select data from review order by data->>'updated' desc,id`,
    )
  ).map((r) => r.data);
}
export async function snapshot() {
  return atomic(async () => ({
    schema: 1,
    records: await records(),
    history: (
      await query<{ data: Entry }>(
        sql`select data from history order by id,revision`,
      )
    ).map((r) => r.data),
  }));
}
async function insert(r: Entry) {
  await query(
    sql`insert into review values(${r.id}::uuid,${r.revision}::int,${JSON.stringify(r)}::jsonb)`,
  );
}
export async function restore(input: unknown, apply: boolean) {
  const b = backup.parse(input);
  return atomic(async () => {
    const dbRows = await records();
    const current = new Set(dbRows.map((r) => r.id));
    const statuses = new Set(
      dbRows.filter((r) => r.kind === "Ревизия").map((r) => r.feature),
    );
    const fresh = b.records.filter((r) => {
      if (current.has(r.id)) return false;
      if (r.kind === "Ревизия") {
        if (statuses.has(r.feature)) return false;
        statuses.add(r.feature);
      }
      return true;
    });
    const allowed = new Set(fresh.map((r) => r.id));
    if (apply) {
      for (const row of fresh) await insert(row);
      for (const h of b.history)
        if (allowed.has(h.id))
          await query(
            sql`insert into history values(${h.id}::uuid,${h.revision}::int,${JSON.stringify(h)}::jsonb)`,
          );
    }
    return {
      imported: fresh.length,
      conflicts: b.records.length - fresh.length,
    };
  });
}
export async function save(input: unknown) {
  const { id, revision, data } = z
    .strictObject({
      id: z.uuid().optional(),
      revision: z.int().nonnegative(),
      data: fields,
    })
    .parse(input);
  return atomic(async () => {
    const now = new Date().toISOString();
    const old = id
      ? (
          await one<{ data: Entry }>(
            sql`select data from review where id=${id}::uuid for update`,
          )
        ).data
      : undefined;
    if (
      (old?.revision ?? 0) !== revision ||
      (old &&
        (old.kind === "Ревизия" || data.kind === "Ревизия") &&
        (old.kind !== data.kind || old.feature !== data.feature))
    )
      throw Error("Conflict");
    const row = entry.parse({
      ...data,
      id: id ?? randomUUID(),
      revision: revision + 1,
      created: old?.created ?? now,
      updated: now,
      version: process.env.LAB_VERSION ?? "unknown",
    });
    if (old) {
      await query(
        sql`insert into history select * from review where id=${id}::uuid`,
      );
      await query(
        sql`update review set data=${JSON.stringify(row)}::jsonb,revision=revision+1 where id=${id}::uuid`,
      );
    } else await insert(row);
    return row;
  });
}
export async function initReview() {
  await query(
    sql`create unique index if not exists verdict_per_feature on review ((data->>'feature')) where data->>'kind'='Ревизия'`,
  );
}
