import { monitorEventLoopDelay } from "node:perf_hooks";
import { freemem } from "node:os";
import { randomBytes, createHash } from "node:crypto";
import { db, query, one, sql, queryCount } from "../apps/api/db";
import { routes, type SessionUser } from "../apps/api/routes";
import "../apps/api/people";
import "../apps/api/catalog";
import "../apps/api/workspace";
import { persona, listing } from "../tests/helpers";
const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const number = (name: string, fallback: number, max: number) => {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw Error(name);
  return n;
};
const seed = number("SEED", 42, 10000),
  profiles = number("PROFILES", 10000, 100000),
  homes = number("HOMES", 1000, 50000),
  messages = number("MESSAGES", 10000, 100000),
  groups = number("TEAMS", 50, 2000),
  expenses = number("EXPENSES", 1000, 100000),
  notices = number("NOTICES", 500, 10000);
async function generate() {
  const extend = process.argv[2] === "extend";
  const { existing, foreign_rows } = await one(
    sql`select count(*)::int existing,count(*) filter(where email not like '%@synthetic.invalid')::int foreign_rows from account`,
  );
  if (foreign_rows || existing >= profiles || (extend && !existing))
    throw Error("Check dataset");

  if (profiles < groups * 2 + 10 || (!extend && existing > 0))
    throw Error("Need empty load DB and enough profiles");
  await db.$transaction(
    async (tx) => {
      const insert = (s: ReturnType<typeof sql>) => tx.$executeRaw(s);
      await insert(sql`insert into account(id,email,hash,name,state,city,budget,startdate,enddate,districts,profile,seen)
 select '00000000-0000-4000-8000-'||lpad(i::text,12,'0'),i||'@synthetic.invalid','disabled','Тест '||i,'Активна','Санкт-Петербург',price,'2030-01-01','2030-03-01',array['Невский'],${JSON.stringify(persona)}::jsonb||jsonb_build_object('name','Тест '||i,'budget',price,'noise',(1+k%3)::text,'clean',(1+k%2)::text,'pet',case when i%7=0 then 'Да' else 'Нет' end,'min',3+k%9,'bio',repeat('а',k%160)),timestamp '2026-01-01'+(k%100)*interval '1 minute'
 from (select i,20000+i price,(i*7919+${seed}::int)%100003 k from generate_series(${existing + 1}::int,${profiles}::int)i) p`);
      if (extend) return;
      await insert(
        sql`insert into chat(id,kind) select '10000000-0000-4000-8000-'||lpad(i::text,12,'0'),'Группа' from generate_series(1,${groups}::int)i`,
      );
      await insert(
        sql`insert into team(id,leader,epoch,recruiting) select id, '00000000-0000-4000-8000-'||lpad((i*2)::text,12,'0'),2,array['00000000-0000-4000-8000-'||lpad((i*2)::text,12,'0'),'00000000-0000-4000-8000-'||lpad((i*2+1)::text,12,'0')] from (select id,right(id,12)::int i from chat)c`,
      );
      await insert(
        sql`insert into member(uid,gid) select unnest(recruiting),id from team`,
      );
      await insert(sql`insert into reader(cid,uid) select gid,uid from member`);
      await insert(
        sql`insert into tenure(gid,epoch,people) select id,epoch,recruiting from team`,
      );
      await insert(
        sql`insert into message(cid,uid,body) select id,leader,'Запись '||i from team cross join generate_series(1,${messages}::int)i where leader=${id(2)}`,
      );
      await insert(
        sql`insert into notice(uid,body,path) select ${id(1)},'Срок '||i,'/group' from generate_series(1,${notices}::int)i`,
      );
      await insert(
        sql`insert into listing(owner,city,district,title,kind,rent,capacity,available,details,state,expires) select ${id(profiles)},'Санкт-Петербург','Невский','Квартира '||i,'Квартира',30000+i*5,3,'2029-01-01',${JSON.stringify(listing.details)}::jsonb,'Опубликовано',now()+interval '30 days' from generate_series(1,${homes}::int)i`,
      );
      await insert(
        sql`insert into saved(uid,lid,revision) select ${id(1)},id,revision from listing order by title limit ${number("SAVED", 100, homes)}`,
      );
      await insert(
        sql`insert into request(uid,lid,revision,participants,details,state) select ${id(1)},id,revision,array[${id(1)}]::text[],'{}','Отправлена' from listing order by title limit ${number("REQUESTS", 50, homes)}`,
      );
      await insert(
        sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,participants,nonce) select id,epoch,leader,'Расходы','Счёт '||i,'',leader,current_date,'Обычный',100+i,recruiting,'test'||i from team cross join generate_series(1,${expenses}::int)i where leader=${id(2)}`,
      );
      await insert(
        sql`insert into routine(period,author,kind,title,category,people,amount,begins,frequency,next_due,nonce) select id,people[1],'Расходы','План','Прочее',people,10000,'2090-01-01','Месяц','2090-01-01','test' from tenure limit ${number("PLANS", groups, groups)}`,
      );
    },
    { timeout: 180000 },
  );
  await db.$executeRaw`analyze`;
  console.log({ profiles, homes, messages, groups, expenses, notices, seed });
}
async function run() {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    process.env.APP_ENV !== "test" ||
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/room_load06" ||
    url.search ||
    url.hash ||
    !["55432", "55437"].includes(url.port) ||
    (await one(sql`select current_database() db`)).db !== "room_load06"
  )
    throw Error("Local load DB only");
  if (["seed", "extend"].includes(process.argv[2])) return generate();
  const mode = process.argv[2],
    http = mode === "http" || mode === "gateway" || mode === "baseline",
    token = randomBytes(32).toString("hex"),
    hash = createHash("sha256").update(token).digest("hex");
  if ((mode === "gateway" || mode === "baseline") && url.port !== "55437")
    throw Error("Scale only");
  if (mode === "http" && url.port !== "55432") throw Error("Use gateway");
  const gid = (await one(sql`select id from team where leader=${id(2)}`)).id;
  const n = number("SAMPLES", 12, 500),
    c = number("CLIENTS", 1, 10);
  const cases: [string, number, Record<string, string>][] = [
    ["people", 1, { max: "21000" }],
    ["people", 1, { max: "30000" }],
    ["people", 1, { scope: "groups" }],
    ["people", 2, { max: "21000" }],
    ["listings", 1, {}],
    ["listings", 1, { min: "30500" }],
    ["notifications", 1, {}],
    ["messages", 2, { id: gid }],
    ["balance", 2, {}],
    ["groups", 2, {}],
  ];
  if (mode === "matrix") {
    cases.splice(
      2,
      0,
      ["people", 1, { max: "45000" }],
      ["people", 1, { max: "70000" }],
    );
  }
  if (process.env.REPORT === "md") {
    console.log(
      "|Маршрут|Параметр|n|Клиентов|Первый мс|p50|p95|Ошибки|SQL|RPS|CPU мс|RSS МиБ|",
    );
    console.log("|---|---|---|---|---|---|---|---|---|---|---|---|");
  }
  if (mode === "gateway" || mode === "baseline") {
    cases.splice(
      0,
      cases.length,
      ["people", 1, { max: "30000" }],
      ["listings", 1, {}],
      ["messages", 2, { id: gid }],
      ["balance", 2, {}],
    );
  }
  const reference =
    mode === "reference" ? await import("../tests/reference/discovery") : null;
  if (mode === "large" || reference)
    cases.splice(0, cases.length, [
      "people",
      number("WHO", 1, profiles),
      { max: String(20000 + profiles) },
    ]);
  const { population } = await one<{ population: number }>(
    sql`select count(*)::int population from account`,
  );
  try {
    for (const [path, who, params] of cases) {
      const failures: Record<string, number> = {};
      const replicas = new Set<string>();
      const route = routes.get("GET " + path)!,
        handler = await route.prepare(params),
        uid = id(who);
      const viewer = await one<SessionUser>(
        sql`select id, name, state, role, '' as token from account where id=${uid}`,
      );
      if (http)
        await query(
          sql`insert into session(token,uid,expires) values(${hash},${uid},now()+interval '10 minutes') on conflict(token) do update set uid=excluded.uid`,
        );
      const call = async () => {
        if (reference)
          return reference.searchPeople(reference.filters.parse(params), uid);
        if (!http) return handler(viewer, null!, null!);
        const res = await fetch(
          "http://127.0.0.1:" +
            (mode === "gateway"
              ? "3087"
              : mode === "baseline"
                ? "4017"
                : "4000") +
            "/api/v1/" +
            path +
            "?" +
            new URLSearchParams(params),
          {
            headers: { cookie: "rm=" + token },
            signal: AbortSignal.timeout(30000),
            redirect: "error",
          },
        );
        const instance = res.headers.get("x-roommate-instance");
        if (instance) replicas.add(instance);
        if (!res.ok) {
          await res.body?.cancel();
          throw Error(String(res.status));
        }
        return res.json();
      };
      const start = performance.now(),
        sample = await call(),
        cold = performance.now() - start;
      if (Array.isArray(sample) && !sample.length) throw Error("Empty " + path);
      const fingerprint =
        path === "people"
          ? createHash("sha256")
              .update(JSON.stringify(sample))
              .digest("hex")
              .slice(0, 16)
          : "-";
      const lag = monitorEventLoopDelay({ resolution: 10 });
      lag.enable();
      const cpu = process.cpuUsage();
      const before = queryCount,
        t = performance.now(),
        times: number[] = [];
      let errors = 0;
      await Promise.all(
        Array.from({ length: c }, async (_, j) => {
          for (let i = j; i < n; i += c) {
            const a = performance.now();
            try {
              await call();
            } catch (error) {
              const status =
                error instanceof Error && /^\d{3}$/.test(error.message)
                  ? error.message
                  : "transport";
              failures[status] = (failures[status] ?? 0) + 1;
              errors++;
            }
            times.push(performance.now() - a);
          }
        }),
      );
      const duration = performance.now() - t;
      lag.disable();
      const used = process.cpuUsage(cpu);
      const cpuMs = (used.user + used.system) / 1000;
      const scenario =
        Object.values(params)[0] === gid
          ? "chat"
          : (Object.values(params)[0] ?? "-");
      times.sort((a, b) => a - b);
      const pct = (p: number) => +times[Math.ceil(p * n) - 1].toFixed(1);
      if (process.env.REPORT === "md") {
        console.log(
          "|" +
            [
              path,
              scenario,
              n,
              c,
              Math.round(cold),
              pct(0.5),
              pct(0.95),
              errors,
              http ? "-" : (queryCount - before) / n,
              ((n * 1000) / duration).toFixed(1),
              Math.round(cpuMs),
              Math.round(process.memoryUsage().rss / 1048576),
            ].join("|") +
            "|",
        );
      } else if (process.env.REPORT === "json") {
        console.log(
          JSON.stringify({
            mode,
            path,
            who,
            profiles,
            population,
            scenario,
            cpuMs,
            heapUsed: process.memoryUsage().heapUsed,
            freeMemory: freemem(),
            loopP95Ms: lag.count ? lag.percentile(95) / 1e6 : null,
            sampleBytes: Buffer.byteLength(JSON.stringify(sample)),
            seed,
            n,
            c,
            first: cold,
            p50: pct(0.5),
            p90: pct(0.9),
            p95: pct(0.95),
            p99: n >= 100 ? pct(0.99) : null,
            errors,
            duration,
            rps: (n * 1000) / duration,
            rss: process.memoryUsage().rss,
            fingerprint,
            sqlCalls: http ? null : (queryCount - before) / n,
            replicas: [...replicas],
            failures,
          }),
        );
      } else
        console.log(
          [
            path,
            who,
            Object.values(params)[0] === gid
              ? "chat"
              : (Object.values(params)[0] ?? "-"),
            n,
            c,
            Math.round(cold),
            pct(0.5),
            pct(0.9),
            pct(0.95),
            n >= 100 ? pct(0.99) : "-",
            errors,
            http ? "-" : (queryCount - before) / n,
            Math.round(duration),
            +((1000 * n) / duration).toFixed(1),
            Math.round(process.memoryUsage().rss / 1048576),
            fingerprint,
          ].join(" "),
        );
      if (errors) process.exitCode = 1;
    }
  } finally {
    if (http) await query(sql`delete from session where token=${hash}`);
  }
}
run().finally(() => db.$disconnect());
