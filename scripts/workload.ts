import { db, query, one, sql, queryCount } from "../apps/api/db";
import { routes } from "../apps/api/routes";
import "../apps/api/people";
import "../apps/api/catalog";
import "../apps/api/activity";
import { listing } from "../tests/helpers";
import { match } from "../apps/api/matching";
async function run() {
  if (
    process.env.APP_ENV !== "test" ||
    (await one(sql`select current_database() db`)).db !== "room_load_after"
  )
    throw Error("Use room_load_after");
  const accounts = await query(
    sql`select id,profile from account where email like '%@synthetic.invalid' order by id limit 1000`,
  );
  if (accounts.length !== 1000) throw Error("Run load.ts first");
  const [me, partner, owner] = accounts;
  if (!(await one(sql`select count(*)::int n from listing`)).n)
    await db.$transaction(
      async (tx) => {
        const [{ id }] = await tx.$queryRaw<{ id: string }[]>(
          sql`insert into chat(kind) values('Группа') returning id`,
        );
        await tx.$executeRaw(
          sql`insert into team(id,leader) values(${id},${me.id})`,
        );
        await tx.$executeRaw(
          sql`insert into member(uid,gid) values(${me.id},${id}),(${partner.id},${id})`,
        );
        await tx.$executeRaw(
          sql`insert into chat(kind,a,b) select 'Личный',${me.id},id from account where id>${partner.id} order by id limit 100`,
        );
        await tx.$executeRaw(
          sql`insert into reader(cid,uid) select id,a from chat where a is not null union all select id,b from chat where b is not null union all select gid,uid from member`,
        );
        await tx.$executeRaw(
          sql`insert into message(cid,uid,body) select id,a,'Запрос на просмотр '||i from chat cross join generate_series(1,100)i where a is not null`,
        );
        await tx.$executeRaw(
          sql`insert into listing(owner,city,district,title,kind,rent,capacity,available,details,state,expires) select ${owner.id},'Санкт-Петербург','Невский','Квартира '||i,'Квартира',30000+i*5,3,'2029-01-01',${JSON.stringify(listing.details)}::jsonb,'Опубликовано',now()+interval '30 days' from generate_series(1,10000)i`,
        );
        await tx.$executeRaw(
          sql`insert into saved(uid,gid,lid,revision) select ${me.id},${id},id,revision from listing limit 100`,
        );
        await tx.$executeRaw(
          sql`insert into activity(uid,action,created) select id,'Регистрация',now()-interval '31 days' from account`,
        );
      },
      { timeout: 180000 },
    );
  const chat = await one(sql`select id from chat where a=${me.id} limit 1`);
  for (const [name, input] of Object.entries({
    listings: {},
    conversations: {},
    messages: { id: chat.id },
    saved: { group: "1" },
    "admin/retention": {},
    parallel: {},
    match: {},
  })) {
    const route = routes.get(
      "GET " + (name === "parallel" ? "listings" : name),
    );
    const data = route?.schema.parse(input);
    const times = [];
    let calls = 0;
    for (let i = 0; i < 11; i++) {
      const before = queryCount,
        t = performance.now();
      if (name === "match") {
        for (const a of accounts) match(me.profile, a.profile);
      } else {
        const rows = await Promise.all(
          accounts
            .slice(0, name === "parallel" ? 5 : 1)
            .map((a) => route!.run(data, a, null!, null!)),
        );
        if (rows.some((x) => Array.isArray(x) && !x.length))
          throw Error("Empty " + name);
      }
      if (i) times.push(+(performance.now() - t).toFixed(1));
      calls = queryCount - before;
    }
    times.sort((a, b) => a - b);
    console.log(
      name,
      times[4],
      times[9],
      calls,
      Math.round(process.memoryUsage().rss / 1048576),
    );
  }
}
run().finally(() => db.$disconnect());
