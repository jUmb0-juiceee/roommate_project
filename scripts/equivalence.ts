import { strict as assert } from "node:assert";
import { db, sql, one } from "../apps/api/db";
import { filters, searchPeople } from "../apps/api/discovery";
import { searchPeople as reference } from "../tests/reference/discovery";
import { createHash } from "node:crypto";

async function run() {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    process.env.APP_ENV !== "test" ||
    url.host !== "127.0.0.1:55437" ||
    url.pathname !== "/room_load06" ||
    url.search
  )
    throw Error("Isolated scale DB only");
  const { n, other } = await one<{ n: number; other: number }>(
    sql`select count(*)::int n,count(*) filter(where email not like '%@synthetic.invalid')::int other from account`,
  );
  assert(n >= 10000 && !other);
  const id = (n: number) =>
    "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const cases: Record<string, string | number>[] = [
    ...[0, 1, 2, 4, 8].map((page) => ({ page, max: 30000 })),
    { max: 30000, sort: "Бюджет" },
    { sort: "Свежие", max: 30000, page: 2 },
    { scope: "groups" },
    { scope: "in" },
    { scope: "out" },
    { scope: "skip" },
    { scope: "saved" },
    { min: 23000, max: 30000 },
    { max: 21010, months: 5 },
    { id: id(210) },
    { max: 30000, hobby: "кино" },
    { max: 30000, pet: "Да" },
    { max: 30000, smoke: "Нет" },
    { max: 20102 },
  ];
  let seed = 42;
  for (let i = 0; i < 10; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    cases.push({
      page: i % 4,
      max: 21000 + (seed % 9000),
      min: 20000 + (seed % 800),
      months: 4 + i,
    });
  }
  const digest = createHash("sha256");
  for (const [i, input] of cases.entries()) {
    const f = filters.parse(input),
      uid = id(i === 13 ? 2 : i >= 19 ? 101 + ((seed + i * 317) % 8000) : 1);
    const before = await reference(f, uid),
      after = await searchPeople(f, uid);
    try {
      assert.deepEqual(after, before);
    } catch {
      throw Error("Mismatch case " + i);
    }
    digest.update(JSON.stringify(after));
  }
  console.log(
    JSON.stringify({
      profiles: n,
      cases: cases.length,
      sha256: digest.digest("hex"),
    }),
  );
}
run().finally(() => db.$disconnect());
