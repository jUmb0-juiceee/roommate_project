import { z } from "zod";
import { route, byId, page } from "./routes";
import { one, query, check, first, sql } from "./db";
import { listing, saveListing } from "./listing-write";
import { parseCsv } from "./csv";
import { csvHeader } from "../../packages/contracts/import";
import { createHash } from "node:crypto";
route(
  "POST listings/import",
  z.strictObject({
    csv: z.string().min(1).max(200000),
    apply: z.boolean(),
    rights: z.literal(true),
  }),
  async (d, u) => {
    check(Buffer.byteLength(d.csv) <= 200000, "Файл больше 200 КБ", 413);
    const [titles, ...lines] = parseCsv(d.csv);
    const header = titles.join(";");
    check(
      header === csvHeader && lines.length > 0 && lines.length <= 50,
      "Используйте шаблон и от 1 до 50 строк",
      422,
    );
    const seen = new Set<string>();
    const reports = [];
    const cities = await query(sql`select id,districts from city limit 100`);
    for (const [i, line] of lines.entries()) {
      const cells = line;
      const [
        source,
        title,
        description,
        city,
        district,
        kind,
        rent,
        capacity,
        available,
        months,
        furniture,
        pet,
        smoke,
        sharing,
        role,
      ] = cells;
      const report = { line: i + 2, source, title, status: "", error: "" };
      reports.push(report);
      const parsed = listing.safeParse({
        title,
        city,
        district,
        kind,
        rent,
        capacity,
        available,
        photos: [],
        details: {
          description,
          months,
          furniture,
          pet,
          smoke,
          sharing,
          role,
          rights: "on",
          permission: "on",
          contact: "Чат платформы",
          utilities: "Неизвестно",
          fee: "Неизвестно",
          regular: 0,
          once: 0,
        },
      });
      if (
        cells.length !== 15 ||
        !/^[-a-zA-Z0-9_]{1,60}$/.test(source) ||
        seen.has(source)
      ) {
        report.error = "Проверьте число полей, кавычки и уникальность sourceId";
        continue;
      }
      seen.add(source);
      if (!parsed.success) {
        report.error = parsed.error.issues
          .map((x) => x.path.join("."))
          .join(", ");
        continue;
      }
      if (
        !cities.some((c) => c.id === city && c.districts.includes(district))
      ) {
        report.error = "Город или район";
        continue;
      }
      const hash = createHash("sha256")
        .update(JSON.stringify(parsed.data))
        .digest("hex");
      const old = await first(
        sql`select i.lid,i.fingerprint,l.revision from listing_import i join listing l on i.lid=l.id where i.uid=${u.id} and i.source=${source} and l.owner=${u.id} for update`,
      );
      if (old?.fingerprint === hash) {
        report.status = "Без изменений";
        continue;
      }
      report.status = old ? "Обновление" : "Новое";
      if (!d.apply) continue;
      const l = await saveListing(
        { ...parsed.data, id: old?.lid, revision: old?.revision },
        u,
      );
      await query(
        sql`update listing set state='На проверке' where id=${l.id} and owner=${u.id}`,
      );
      await query(
        sql`insert into listing_import(uid,source,lid,fingerprint) values(${u.id},${source},${l.id},${hash}) on conflict(uid,source) do update set fingerprint=excluded.fingerprint,attested=now()`,
      );
    }
    if (d.apply)
      check(!reports.some((r) => r.error), "Есть ошибки. Импорт отменён", 422);
    if (d.apply)
      await query(
        sql`insert into import_log(uid,reports) values(${u.id},${JSON.stringify(reports)}::jsonb)`,
      );
    return { reports };
  },
);
route("POST listings/copy", byId, async (d, u) =>
  one(
    sql`insert into listing(owner,city,district,title,kind,rent,capacity,available,details,photos) select owner,city,district,title,kind,rent,capacity,available,details,photos from listing where owner=${u.id} and id=${d.id} returning id`,
  ),
);
route("GET imports", z.strictObject({ page }), async (d, u) =>
  query(
    sql`select id,created,reports from import_log where uid=${u.id} order by id desc limit 20 offset ${20 * d.page}`,
  ),
);
