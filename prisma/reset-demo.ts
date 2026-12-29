import { db, one, sql } from "../apps/api/db";
async function reset() {
  if (
    process.env.APP_ENV !== "development" ||
    process.env.DEMO_MODE !== "true" ||
    !process.env.DATABASE_URL?.endsWith("/room_demo") ||
    !process.argv.includes("--erase-room-demo")
  )
    throw Error(
      "Requires development DEMO_MODE and explicit --erase-room-demo",
    );
  const s = await one(
    sql`select current_database() name,exists(select from account where id not like 'aaaa0000-0000-4000-8000-%' or email not like '%@room.test') other`,
  );
  if (s.name !== "room_demo" || s.other)
    throw Error("Refusing to erase a mixed or non-demo database");
  await db.$executeRaw`truncate table account restart identity cascade`;
}
reset().finally(() => db.$disconnect());
