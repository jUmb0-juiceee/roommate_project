import { check } from "./db";
export function parseCsv(input: string) {
  const source = input
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimEnd();
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (source[i + 1] === '"') {
        value += c;
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ";" || c === "\n") {
      row.push(value.trim());
      value = "";
      closed = false;
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
      check(
        row.length <= 30 && rows.length <= 50,
        "Слишком много полей или записей",
        422,
      );
    } else if (c === '"' && !value && !closed) {
      quoted = true;
    } else {
      check(!closed && c !== '"', "Кавычки в записи " + (rows.length + 1), 422);
      value += c;
    }
  }
  check(!quoted, "Не закрыты кавычки в записи " + (rows.length + 1), 422);
  row.push(value.trim());
  rows.push(row);
  return rows;
}
