import { hash } from "argon2";
import { atomic, db, query, one, sql, first } from "../apps/api/db";
import { complete } from "../packages/contracts";
const id = (n: number) =>
  "aaaa0000-0000-4000-8000-" + String(n).padStart(12, "0");
const date = (days: number) =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const city = "Санкт-Петербург";
async function main() {
  if (
    process.env.APP_ENV !== "development" ||
    process.env.DEMO_MODE !== "true" ||
    !process.env.DATABASE_URL?.endsWith("/room_demo") ||
    (await one(sql`select current_database() name`)).name !== "room_demo"
  )
    throw Error("Requires development DEMO_MODE and room_demo");
  if (await first(sql`select id from account where id=${id(1)}`))
    return expand();
  const password = await hash("Roommate!2026");
  const districts = (
    await one(sql`select districts from city where id=${city}`)
  ).districts;
  await atomic(async () => {
    const names =
      "Анна Максим Ирина Артём Ольга Олег Юлия Марк Дарья Вадим Катя Яна Антон Роман Алина Павел Соня Арсений Эля Кирилл Никита Вика Алла Денис Марат Кира Василий Зоя Лев Мария".split(
        " ",
      );
    for (let i = 1; i <= 30; i++) {
      const login =
        [
          "",
          "anna",
          "max",
          "ira",
          "owner",
          "moderator",
          "admin",
          "team",
          "team2",
        ][i] || "user" + i;
      const p = complete.parse({
        name: names[i - 1],
        age: 19 + (i % 15),
        city,
        goal: i % 4 ? "Сосед" : "Квартира",
        bio: [
          "Ценю тишину по вечерам. Работаю из дома.",
          "Люблю готовить и гулять в парках. Ищу спокойных соседей.",
          "Учусь и работаю, за порядок в общих комнатах.",
        ][i % 3],
        districts:
          i <= 3 || i === 7 || i === 8
            ? ["Невский", "Центральный"]
            : i % 2
              ? [districts[i % 18]]
              : [],
        districtRule: "Строго",
        budget: 32000 + (i % 7) * 3500,
        basis: "Все расходы",
        entry: 110000,
        startdate: date(7 + (i % 5)),
        enddate: date(60),
        min: 6,
        max: 12,
        size: "2 или 3",
        sleep: i % 4 ? "Ранний" : "Поздний",
        sleepRule: "Желательно",
        noise: "2",
        noiseRule: "Желательно",
        guests: i % 3 ? "1" : "2",
        guestsRule: "Желательно",
        clean: String(1 + (i % 3)),
        cleanRule: "Желательно",
        pet: i % 5 ? "Нет" : "Да",
        pets: "Нельзя",
        smoke: i % 9 ? "Нет" : "Да",
        smoking: "Нельзя",
      });
      await query(
        sql`insert into account(id,name,email,hash,role,state,city,districts,budget,startdate,enddate,profile) values(${id(i)},${p.name},${login + "@room.test"},${password},${i === 6 ? "admin" : i === 5 ? "moderator" : "user"},${[4, 5, 6].includes(i) ? "Пауза" : "Активна"},${city},${p.districts}::text[],${p.budget}::int,${p.startdate}::date,${p.enddate}::date,${JSON.stringify(p)}::jsonb)`,
      );
    }
    for (let i = 1; i <= 30; i++) {
      const kind = i % 5 === 0 ? "Комната" : i % 7 === 0 ? "Место" : "Квартира";
      const district = i < 4 ? "Невский" : districts[i % 18];
      const title =
        kind +
        " · " +
        ["у сквера", "с видом во двор", "рядом с парком", "на тихой улице"][
          i % 4
        ] +
        " №" +
        i;
      const details = {
        description:
          "Учебный пример. " +
          (i % 2
            ? "Светлая кухня, раздельные комнаты."
            : "Тихий двор, окна выходят на юг."),
        role: "Собственник",
        rights: "on",
        contact: "В чате",
        rooms: 2 + (i % 2),
        months: 6,
        furniture: "Да",
        pet: i % 3 ? "Нет" : "Да",
        smoke: "Нет",
        sharing: "Да",
        deposit: i % 2 ? 25000 : 0,
        regular: 0,
        once: 0,
        fee: i % 3 ? "Нет" : "Процент",
        amount: 20,
        utilities: ["Неизвестно", "Отдельно", "Включены"][i % 3],
        utility: 3200,
      };
      await query(
        sql`insert into listing(id,owner,city,district,title,kind,rent,capacity,available,details,state,expires) values(${id(100 + i)},${id(4)},${city},${district},${title},${kind},${kind === "Квартира" ? 48000 + i * 900 : 21000 + i * 250}::int,${kind === "Комната" ? 1 : 3}::int,${date(i % 10)}::date,${JSON.stringify(details)}::jsonb,${i === 27 ? "На проверке" : i === 28 ? "Пауза" : i === 29 ? "Черновик" : "Опубликовано"},${new Date(date(i === 30 ? -1 : 30))})`,
      );
    }
    await query(
      sql`insert into interest(src,dst,kind) values(${id(2)},${id(1)},'like')`,
    );
    await query(sql`insert into chat(id,kind) values(${id(50)},'Группа')`);
    await query(sql`insert into team(id,leader) values(${id(50)},${id(7)})`);
    for (const i of [7, 8]) {
      await query(sql`insert into member(uid,gid) values(${id(i)},${id(50)})`);
      await query(sql`insert into reader(cid,uid) values(${id(50)},${id(i)})`);
      await query(
        sql`insert into message(cid,uid,body) values(${id(50)},${id(i)},${i === 7 ? "Посмотрим квартиру у парка?" : "Да, давай вечером."})`,
      );
    }
    await query(
      sql`insert into saved(uid,gid,lid,revision) values(${id(7)},${id(50)},${id(101)},1)`,
    );
    for (const i of [1, 2])
      await query(
        sql`insert into saved(uid,url,title,price,note) values(${id(1)},${"https://example.org/demo/" + i},${"Учебная ссылка " + i},45000,'Проверить условия')`,
      );
    const details = {
      date: date(20),
      intro: "Юля и Марк",
      body: "Хотим договориться о просмотре",
      slots: "Вечером",
      monthly: 5210000,
      unknown: false,
    };
    await query(
      sql`insert into request(id,lid,uid,gid,revision,participants,details,state,submitted) values(${id(60)},${id(101)},${id(7)},${id(50)},1,${[id(7), id(8)]}::text[],${JSON.stringify(details)}::jsonb,'Отправлена',true)`,
    );
    await query(
      sql`insert into event(rid,actor,body) values(${id(60)},${id(7)},'Отправлена')`,
    );
    for (const i of [4, 7, 8])
      await query(
        sql`insert into notice(uid,body,path) values(${id(i)},'Заявка отправлена','/applications')`,
      );
    await query(
      sql`insert into notice(uid,body,path) values(${id(1)},'Новый интерес','/people?scope=in')`,
    );
  });
  console.log("Demo installed");
  await expand();
}
main()
  .then(expand04)
  .then(expand05)
  .finally(() => db.$disconnect());

async function expand() {
  if (await first(sql`select name from demo_extension where name='v03'`))
    return console.log("Demo already installed");
  const password = await hash("Roommate!2026");
  await atomic(async () => {
    const flag = await first(
      sql`insert into demo_extension values('v03') on conflict do nothing returning name`,
    );
    if (!flag) return;
    const logins = ["intro", "intro2", "pair", "pair2", "home", "home2"];
    for (const [i, login] of logins.entries()) {
      const name = ["Лена", "Саша", "Илья", "Аня", "Вера", "Ян"][i];
      const p = demoProfile(name, i);
      await query(
        sql`insert into account(id,name,email,hash,state,city,districts,budget,startdate,enddate,profile) values(${id(300 + i)},${name},${login + "@room.test"},${password},'Активна',${city},${p.districts}::text[],${p.budget}::int,${p.startdate}::date,${p.enddate}::date,${JSON.stringify(p)}::jsonb)`,
      );
    }
    await query(
      sql`insert into chat(id,kind,a,b) values(${id(330)},'Личный',${id(300)},${id(301)})`,
    );
    await query(
      sql`insert into reader(cid,uid) values(${id(330)},${id(300)}),(${id(330)},${id(301)})`,
    );
    await query(
      sql`insert into message(cid,uid,body) values(${id(330)},${id(301)},'Привет! Обсудим режим дня и гостей?')`,
    );
    for (const i of [302, 304]) {
      const gid = id(i + 30),
        members = [id(i), id(i + 1)];
      await query(sql`insert into chat(id,kind) values(${gid},'Группа')`);
      await query(
        sql`insert into team(id,leader,living,recruiting) values(${gid},${members[0]},${i === 304},${i === 302 ? members : []}::text[])`,
      );
      for (const uid of members) {
        await query(sql`insert into member(uid,gid) values(${uid},${gid})`);
        await query(sql`insert into reader(cid,uid) values(${gid},${uid})`);
      }
      if (i === 304)
        await query(
          sql`update member set leaves_on=${date(45)}::date where uid=${members[1]}`,
        );
      for (const [kind, title, amount, days] of (i === 302
        ? [
            ["Задачи", "Согласовать время просмотра", 0, 2],
            ["Переезд", "Заказать машину", 450000, 18],
            ["Голосования", "Когда удобнее смотреть квартиру?", 0, 1],
          ]
        : [
            ["Расходы", "Интернет", 95000, 0],
            ["Покупки", "Средство для мытья посуды", 23000, 1],
            ["Обязанности", "Уборка кухни", 0, 2],
            ["Правила", "Тишина после 23 часов", 0, 4],
          ]) as [string, string, number, number][]) {
        await query(
          sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,options,participants,nonce) values(${gid},1,${members[0]},${kind},${title},'',${members[0]},${date(days)}::date,'Обычный',${amount}::int,${kind === "Голосования" ? ["Утром", "Вечером"] : []}::text[],${members}::text[],${kind})`,
        );
      }
    }
    await query(
      sql`insert into saved(uid,gid,lid,revision) select ${id(302)},${id(332)},id,revision from listing where owner=${id(4)} and state='Опубликовано' and expires>now() and capacity>=2 order by id limit 2`,
    );
  });
  console.log("Demo v0.3 installed");
}

function demoProfile(name: string, i: number) {
  return complete.parse({
    name,
    city,
    age: 24 + i,
    bio: "Ищу спокойных соседей. Люблю готовить и гулять.",
    social: "По ситуации",
    interests: i % 2 ? "Шахматы, прогулки" : "Шахматы, кино",
    work: "Учёба и работа",
    districts: ["Невский", "Центральный"],
    districtRule: "Желательно",
    goal: i === 4 ? "Ищу замену" : "Сосед",
    size: "2 или 3",
    budget: 39000 + i * 500,
    entry: 99000,
    basis: "Все расходы",
    startdate: date(8),
    enddate: date(54),
    min: 6,
    max: 12,
    sleep: "Ранний",
    sleepRule: "Желательно",
    noise: "2",
    noiseRule: "Желательно",
    clean: "2",
    cleanRule: "Желательно",
    guests: "2",
    guestsRule: "Желательно",
    pet: "Нет",
    pets: "Можно",
    smoke: "Нет",
    smoking: "Нельзя",
  });
}

async function expand04() {
  if (await first(sql`select name from demo_extension where name='v04'`))
    return;
  const password = await hash("Roommate!2026");
  await atomic(async () => {
    if (
      !(await first(
        sql`insert into demo_extension values('v04') on conflict do nothing returning name`,
      ))
    )
      return;
    for (const [i, login] of ["flat", "flat2", "flat3", "former"].entries()) {
      const name = ["Даша", "Глеб", "Ася", "Иван"][i],
        p = demoProfile(name, i);
      await query(
        sql`insert into account(id,name,email,hash,state,city,districts,budget,startdate,enddate,profile) values(${id(400 + i)},${name},${login + "@room.test"},${password},'Активна',${city},${p.districts}::text[],${p.budget}::int,${p.startdate}::date,${p.enddate}::date,${JSON.stringify(p)}::jsonb)`,
      );
    }
    const gid = id(440),
      people = [id(400), id(401), id(402)],
      old = [id(400), id(403)];
    await query(sql`insert into chat(id,kind) values(${gid},'Группа')`);
    await query(
      sql`insert into team(id,leader,epoch,living) values(${gid},${id(400)},2,true)`,
    );
    await query(
      sql`insert into tenure(id,gid,epoch,people,started,ended) values(${id(441)},${gid},1,${old}::text[],now()-interval '2 months',now()-interval '1 month')`,
    );
    await query(
      sql`insert into tenure(id,gid,epoch,people,started) values(${id(442)},${gid},2,${people}::text[],now()-interval '1 month')`,
    );
    for (const uid of people) {
      await query(
        sql`insert into member(uid,gid,joined) values(${uid},${gid},now()-interval '1 month')`,
      );
      await query(sql`insert into reader(cid,uid) values(${gid},${uid})`);
    }
    await query(sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,participants,nonce,category,created)
 values(${gid},1,${id(400)},'Расходы','Последний счёт за свет','',${id(400)},current_date-35,'Обычный',300000,${old}::text[],'archive','Коммунальные услуги',now()-interval '35 days')`);
    await query(
      sql`insert into repayment(period,sender,recipient,amount,state,nonce,resolved) values(${id(441)},${id(403)},${id(400)},50000,'Получено','first',now()),(${id(441)},${id(403)},${id(400)},30000,'Ожидает','second',null)`,
    );
    for (const [kind, title, amount, state] of [
      ["Инвентарь", "Общий холодильник", 2200000, "Исправно"],
      ["Проблемы", "Течёт кран", 250000, "В работе"],
      ["Расходы", "Закупка продуктов", 350000, "Открыто"],
      ["Расходы", "Уточнить стоимость ремонта", 120000, "Спорный"],
      ["Покупки", "Кухонные полотенца", 65000, "Открыто"],
    ] as const) {
      await query(
        sql`insert into work_item(gid,epoch,author,kind,title,body,owner,due,priority,amount,participants,nonce,state) values(${gid},2,${id(400)},${kind},${title},'',${kind === "Инвентарь" ? null : id(400)},current_date,'Обычный',${amount}::int,${people}::text[],${title},${state})`,
      );
    }
    for (const [i, kind] of ["Расходы", "Обязанности"].entries()) {
      const r = await one(
        sql`insert into routine(period,author,kind,title,category,people,amount,begins,frequency,next_due,step,nonce) values(${id(442)},${id(400)},${kind},${i ? "Уборка по очереди" : "Домашний интернет"},${i ? "Прочее" : "Интернет"},${people}::text[],${i ? 0 : 90000}::int,current_date+1,${i ? "Неделя" : "Месяц"},${date(i ? 8 : 29)}::date,1,${kind}) returning id`,
      );
      await query(
        sql`insert into occurrence(series,scheduled,due,owner,amount) values(${r.id},current_date+1,current_date+1,${people[0]},${i ? 0 : 90000}::int)`,
      );
    }
    await query(
      sql`update routine set next_due=(begins+interval '1 month')::date where period=${id(442)} and kind='Расходы'`,
    );
    await query(
      sql`insert into spending_limit values(${id(442)},'group',date_trunc('month',current_date)::date,'Все',1200000)`,
    );
    await query(
      sql`insert into watch(gid,epoch,title,district,maximum,kind) values(${gid},2,'Квартира на троих','',100000,'Квартира')`,
    );
    await query(
      sql`insert into saved(uid,gid,url,title,price,note,responsible,deadline) values(${id(400)},${gid},'https://example.org/demo/flat','Вариант у сада',84000,'Уточнить стоимость КУ',${id(401)},current_date+2)`,
    );
    await query(
      sql`insert into feedback(uid,body) values(${id(403)},'Где проверить расчёты за прошлый период?')`,
    );
  });
  console.log("Demo v0.4 installed");
}

async function expand05() {
  await atomic(async () => {
    if (
      !(await first(
        sql`insert into demo_extension values('v05') on conflict do nothing returning name`,
      ))
    )
      return;
    const b = await first(
      sql`insert into bond(period,author,contributions,confirmed) select id,${id(400)},array[1200000,1000000,800000],people from tenure where id=${id(442)} and ended is null and not exists(select from bond where period=${id(442)}) returning id,confirmed`,
    );
    if (b)
      await query(
        sql`insert into bond_event(bid,author,kind,reason,shares,approved,state,resolved_by) values(${b.id},${id(400)},'Возврат','Вернули первую часть',array[120000,100000,80000],${b.confirmed}::text[],'Принято',${id(402)})`,
      );
    const ext = {
      kind: "Квартира",
      city,
      source: "Учебная карточка",
      area: 54,
      rooms: 2,
      capacity: 3,
      utility: 3700,
      regular: 600,
      deposit: 50000,
      commission: 0,
      availability: "Доступно",
      sharing: "Да",
      pros: "Две отдельные комнаты",
      cons: "Уточнить разовые расходы",
      checked: date(0),
    };
    await query(
      sql`insert into saved(uid,gid,url,title,price,note,ext) select uid,gid,'https://example.org/demo/v05','Две комнаты у парка',55000,'',${JSON.stringify(ext)}::jsonb from member where uid=${id(302)} and gid=${id(332)} on conflict do nothing`,
    );
  });
}
