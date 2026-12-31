import { test, expect } from "vitest";
import { match } from "../apps/api/matching";
const a = {
  city: "СПб",
  size: "2",
  budget: 30000,
  startdate: "2027-01-01",
  enddate: "2027-01-01",
  min: 6,
  max: 6,
  districts: ["Центр"],
  districtRule: "Строго",
};
test("symmetric weighted partial preferences", () => {
  const b = { ...a, budget: 15000 };
  expect(match(a, b)).toEqual(match(b, a));
  expect(match(a, b)?.score).toBe(82);
  expect(match({ ...a, districts: [] }, b)?.score).toBe(71);
  expect(match(a, {})).toBeNull();
});
test("strict exclusions", () => {
  for (const delta of [
    { size: "3" },
    { districts: ["Север"] },
    { startdate: "2027-01-02" },
    { pet: "Да" },
    { smoke: "Да" },
  ])
    expect(
      match(
        { ...a, pets: "Нельзя", smoking: "Нельзя" },
        { ...a, pet: "Нет", smoke: "Нет", ...delta },
      ),
    ).toBeNull();
});
import { cost } from "../apps/api/cost";
test("cost per bed, percentage, cents, budgets, missing fees", () => {
  const l = {
    kind: "Место",
    capacity: 3,
    rent: 10001,
    details: {
      regular: 1,
      once: 0,
      fee: "Процент",
      amount: 10,
      utilities: "Отдельно",
      utility: 100,
      deposit: 0,
    },
  };
  const c = cost(l, 3, [{ budget: 9000 }]);
  expect(c.monthly).toBe(3010400);
  expect(c.commission).toBe(300030);
  expect(c.shares.reduce((a, b) => a + b)).toBe(c.monthly);
  expect(c.fit).toBe("Выше бюджета");
  expect(
    cost(
      {
        ...l,
        kind: "Квартира",
        details: { ...l.details, utilities: "Неизвестно" },
      },
      2,
    ).monthlyUnknown,
  ).toBe(true);
  expect(() => cost(l, 4)).toThrow();
});
test("overlap, strict rules and neutral answers", () => {
  const first = {
    ...a,
    enddate: "2027-01-03",
    size: "2 или 3",
    sleep: "Ранний",
    sleepRule: "Строго",
  };
  const second = {
    ...first,
    startdate: "2027-01-03",
    enddate: "2027-01-05",
    size: "3",
    sleep: "Гибкий",
  };
  expect(match(first, second)?.breakdown["Пересечение дат и срока"]).toBe(60);
  expect(match(first, second)?.breakdown["Режим сна"]).toBeUndefined();
  expect(match(first, { ...second, sleep: "Поздний" })).toBeNull();
  expect(match(first, { ...second, sleep: undefined })).toBeNull();
  expect(match(first, { ...second, min: 7, max: 11 })).toBeNull();
  expect(match(first, first)?.score).toBe(100);
});
test("room price stays fixed and unknown entry fees remain visible", () => {
  const l = {
    kind: "Комната",
    rent: 30001,
    capacity: 3,
    details: { fee: "Неизвестно", regular: 0, once: 5, utilities: "Включены" },
  };
  const c = cost(l, 3);
  expect(c.rent).toBe(3000100);
  expect(c.shares).toEqual([1000034, 1000033, 1000033]);
  expect(c.entryUnknown).toBe(true);
  expect(c.monthlyUnknown).toBe(false);
  expect(c.entry).toBe(3000600);
  const fixed = cost(
    {
      ...l,
      details: { ...l.details, fee: "Сумма", amount: 1000, deposit: 30000 },
    },
    1,
    [{ budget: 50000, entry: 60000, basis: "Все расходы" }],
  );
  expect(fixed.commission).toBe(100000);
  expect(fixed.fit).toBe("Выше бюджета");
});

test("custom split requires all current members and current revision", () => {
  const l = {
    city: a.city,
    district: "Центр",
    kind: "Квартира",
    rent: 50000,
    capacity: 2,
    revision: 2,
    details: {
      regular: 0,
      once: 0,
      deposit: 20000,
      fee: "Нет",
      utilities: "Включены",
      sharing: "Да",
      pet: "Нет",
    },
  };
  const members = [
    { ...a, id: "a", name: "Анна", entry: 35000, basis: "Все расходы" },
    { ...a, id: "b", name: "Борис", entry: 40000, basis: "Все расходы" },
  ];
  const plan = {
    revision: 2,
    approvals: ["a", "b"],
    shares: { a: 2900000, b: 2100000 },
    extras: { a: 800000, b: 1200000 },
  };
  const agreed = cost(l, 2, members, plan);
  expect(agreed.initial).toEqual([3700000, 3300000]);
  expect(agreed.reasons).toContain("Анна · превышен бюджет въезда");
  for (const stale of [{ revision: 1 }, { approvals: ["a", "c"] }]) {
    const fallback = cost(l, 2, members, { ...plan, ...stale });
    expect(fallback.customPending).toBe(true);
    expect(fallback.initial).toEqual([3500000, 3500000]);
  }
  expect(cost(l, 2, [members[0], { ...members[1], pet: "Да" }], plan).fit).toBe(
    "Не подходит",
  );
});

test("group limits use full price and preferences stay soft", () => {
  const l = {
    city: a.city,
    district: "Центр",
    kind: "Место",
    rent: 20000,
    capacity: 2,
    details: {
      regular: 100,
      utility: 200,
      utilities: "Отдельно",
      fee: "Нет",
      deposit: 0,
      once: 0,
    },
  };
  const person = {
    ...a,
    basis: "Все расходы",
    name: "Тест",
    entry: 50000,
    districtRule: "Желательно",
    districts: ["Север"],
    groupLimits: { district: "Центр", max: 40300 },
  };
  const valid = cost(l, 2, [person, person]);
  expect(valid.conflicts).toEqual([]);
  expect(valid.reasons.join(" ")).toContain("предпочтительный район");
  expect(cost({ ...l, rent: 20001 }, 2, [person, person]).fit).toBe(
    "Не подходит",
  );
});
test("private social preferences have no ranking impact", () => {
  const b = { ...a, social: "Люблю общение" };
  expect(match({ ...a, social: "По ситуации", hidden: ["social"] }, b)).toEqual(
    match(a, b),
  );
  expect(match({ ...a, social: "По ситуации" }, b)?.score).toBeLessThan(100);
});

import { distribute } from "../packages/contracts/split";
test("percentage allocation conserves every kopeck and breaks ties predictably", () => {
  expect(distribute(10001, [5000, 5000])).toEqual([5001, 5000]);
  expect(distribute(100, [3333, 3333, 3334])).toEqual([33, 33, 34]);
  expect(distribute(5999999999, [1000, 9000])).toEqual([600000000, 5399999999]);
  expect(() => distribute(1, [3333, 3333, 3333])).toThrow();
  expect(() => distribute(1, [-1, 10001])).toThrow();
});

import { divide } from "../packages/contracts/ledger";
test("expense allocations conserve kopecks, including ties and large weights", () => {
  expect(divide(101, 2, "Проценты", [5000, 5000])).toEqual([51, 50]);
  expect(divide(100, 2, "Суммы", [1, 98])).toBeNull();
  expect(divide(100, 2, "Проценты", [100, 0])).toBeNull();
  expect(divide(100, 2, "Веса", [0, 0])).toBeNull();
  for (let n = 1; n < 80; n++)
    expect(
      divide(1000000000 - n, 3, "Веса", [n, 999999999, n + 2])!.reduce(
        (a, b) => a + b,
      ),
    ).toBe(1000000000 - n);
});

import { nextDue } from "../apps/api/routines";
test("recurrence keeps original month anchor", () => {
  expect(nextDue("2028-01-31", "Месяц", 1)).toBe("2028-02-29");
  expect(nextDue("2028-01-31", "Месяц", 2)).toBe("2028-03-31");
  expect(nextDue("2028-02-29", "Год", 1)).toBe("2029-02-28");
  expect(nextDue("2028-12-30", "Неделя", 1)).toBe("2029-01-06");
});

import { csvReport } from "../packages/contracts/ledger";
test("report quotes multiline cells and protects spreadsheet formulas", () => {
  const csv = csvReport([["  =1+1", "@test", 'a";b\nc', 31]]);
  expect(csv).toContain("'  =1+1");
  expect(csv).toContain("'@test");
  expect(csv).toContain('"a"";b\nc"');
});

import { externalCard } from "../apps/api/external";
test("manual expenses distinguish unknown from explicit zero", () => {
  const base = {
    price: 40000,
    ext: { utility: 2100, deposit: 0, commission: 0, once: 0 },
  };
  const unknown = cost(externalCard(base), 1);
  expect(unknown.monthly).toBe(4210000);
  expect(unknown.monthlyUnknown).toBe(true);
  expect(unknown.entryUnknown).toBe(true);
  const exact = cost(
    externalCard({ ...base, ext: { ...base.ext, regular: 0 } }),
    1,
  );
  expect(exact.entry).toBe(4210000);
  expect(exact.entryUnknown).toBe(false);
});
test("proportional deposit returns conserve each contribution to the last cent", () => {
  const start = [1, 52, 101],
    remaining = start.slice(),
    paid = [0, 0, 0];
  for (const amount of [1, 37, 51, 64, 1]) {
    const shares = divide(amount, 3, "Веса", remaining)!;
    expect(shares.reduce((a, b) => a + b, 0)).toEqual(amount);
    shares.forEach((v, i) => {
      remaining[i] -= v;
      paid[i] += v;
      expect(remaining[i]).toBeGreaterThanOrEqual(0);
    });
  }
  expect(paid).toEqual(start);
});

import { balance } from "../apps/api/balance";
test("deterministic weighted and uneven settlements conserve every cent", () => {
  const members = ["a", "b", "c"];
  let seed = 42;
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  }
  for (let i = 0; i < 500; i++) {
    const amount = 1 + (next() % 1000000000);
    const weights = members.map(() => 1 + (next() % 10000));
    const shares = divide(amount, 3, i % 2 ? "Поровну" : "Веса", weights)!;
    expect(shares.reduce((a, b) => a + b, 0)).toBe(amount);
    const rows = [
      { owner: members[i % 3], participants: members, amount, shares },
    ];
    const { transfers, summary } = balance(members, rows);
    expect(summary.reduce((v, r) => v + r.net, 0)).toBe(0);
    const settled = balance(members, [
      ...rows,
      ...transfers.map((t) => ({
        owner: t.from,
        participants: [t.to],
        amount: t.amount,
        payment: true,
      })),
    ]);
    expect(settled.summary.every((r) => r.net === 0)).toBe(true);
  }
});

import { configuration } from "../apps/api/environment";
test("runtime separates demo, load, test and production databases", () => {
  const prod = {
    ORIGIN: "https://room.example",
    APP_ENV: "production",
    DATABASE_URL: "postgresql://localhost/private",
  };
  expect(configuration(prod).test).toBe(false);
  for (const values of [
    { DEMO_MODE: "true" },
    { ORIGIN: "http://room.example" },
    { ORIGIN: "https://room.example/path" },
    { API_PORT: "0" },
    { DATABASE_URL: "postgresql://localhost/room_load06?schema=public" },
    { APP_ENV: "test" },
  ])
    expect(() => configuration({ ...prod, ...values })).toThrow();
});

import { budgetWindow } from "../apps/api/ranking";
test("budget pruning retains all ties even with ideal other dimensions", () => {
  for (const a of [1, 100, 20001, 10000000]) {
    for (let score = 80; score <= 100; score++) {
      const window = budgetWindow(a, score);
      for (const b of [
        a,
        1,
        10000000,
        ...(window
          ? [window.low - 1, window.low, window.high, window.high + 1]
          : []),
      ]) {
        if (b < 1 || !window) continue;
        const best = Math.round(
          ((85 + (20 * Math.min(a, b)) / Math.max(a, b)) * 100) / 105,
        );
        if (best >= score)
          expect(b >= window.low && b <= window.high).toBe(true);
      }
    }
  }
  expect(budgetWindow(30000, 70)).toBeNull();
});

test("invalid workers and untrusted proxy masks are rejected", () => {
  const env = {
    APP_ENV: "test",
    ORIGIN: "http://127.0.0.1:3000",
    DATABASE_URL: "postgresql://localhost/room_test",
  };
  expect(configuration(env).worker).toBe("inline");
  for (const bad of [
    { JOBS_MODE: "on" },
    { TRUSTED_PROXY: "0.0.0.0/0" },
    { RATE_STORE: "random" },
    { INSTANCE_ID: "bad value" },
  ])
    expect(() => configuration({ ...env, ...bad })).toThrow();
});
