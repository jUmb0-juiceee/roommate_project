import { db, query, one, sql, queryCount } from "../apps/api/db";
import { routes, type SessionUser } from "../apps/api/routes";
import "../apps/api/people";
import "../apps/api/catalog";
import { persona } from "../tests/helpers";
async function run() {
  if (
    process.env.APP_ENV !== "test" ||
    !["room_load", "room_load_after"].includes(
      (await one(sql`select current_database() db`)).db,
    )
  )
    throw Error("Requires room_load");
  const user = "00000000-0000-4000-8000-000000000001";
  for (const n of [1000, 10000, 50000]) {
    const { existing } = await one(
      sql`select count(*)::int existing from account`,
    );
    if (existing >= n) throw Error("Use an empty load database");
    await query(sql`insert into account(id,email,hash,name,state,city,budget,startdate,enddate,profile)
 select case when i=1 then ${user} else gen_random_uuid()::text end,i||'@synthetic.invalid','disabled','Тест','Активна','Санкт-Петербург',30000+i%40000,'2030-01-01','2030-03-01',${JSON.stringify(persona)}::jsonb||jsonb_build_object('budget',30000+i%40000,'noise',(1+i%3)::text,'pet',case when i%7=0 then 'Да' else 'Нет' end) from generate_series(${existing}::int+1,${n}::int)i`);
    await db.$executeRaw`analyze account`;
    const r = routes.get("GET people")!;
    const times = [];
    let calls = 0;
    const viewer = await one<SessionUser>(
      sql`select id, name, state, role, '' as token from account where id=${user}`,
    );
    for (let i = 0; i < 6; i++) {
      const before = queryCount,
        t = performance.now();
      const rows = (await (
        await r.prepare({ page: 0 })
      )(viewer, null!, null!)) as unknown[];
      if (rows.length !== 20) throw Error("bad result");
      calls = queryCount - before;
      if (i) times.push(Math.round(performance.now() - t));
    }
    times.sort((a, b) => a - b);
    console.log({
      n,
      p50: times[2],
      p95: times[4],
      calls,
      rss: Math.round(process.memoryUsage().rss / 1048576),
    });
  }
  console.log(
    await query(
      sql`explain analyze select id from account where city='Санкт-Петербург' and state='Активна' order by id limit 1000`,
    ),
  );
}
run().finally(() => db.$disconnect());
