import { randomUUID } from "node:crypto";
import { origin, type Scenario } from "./config";
const id = (n: number) =>
  "aaaa0000-0000-4000-8000-" + String(n).padStart(12, "0");
const base = "http://127.0.0.1:4000/api/v1/";
async function call(path: string, data?: object, cookie = "") {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: {
      origin,
      cookie,
      "x-roommate": "1",
      "content-type": "application/json",
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error(path);
  return r;
}
async function as(login: string) {
  const r = await call("auth/login", {
    email: login + "@room.test",
    password: "Roommate!2026",
  });
  const cookie = r.headers.getSetCookie()[0].split(";")[0];
  return (path: string, data?: object) => call(path, data, cookie);
}
export async function populate(k: Scenario) {
  if (k === "draft" || k === "complete") {
    await call("auth/register", {
      email: "newbie@room.test",
      name: "Соня",
      password: "Roommate!2026",
      adult: "on",
      terms: "on",
    });
    if (k === "complete") {
      const newbie = await as("newbie"),
        anna = await as("anna");
      const data = await (await anna("profile")).json();
      delete data.state;
      delete data.resumeOn;
      data.name = "Соня";
      data.social = "По ситуации";
      data.hidden = ["social"];
      await newbie("profile", { data, state: "Активна" });
      await newbie("profile", { data, state: "Активна" });
    }
  } else if (k === "sessions") {
    await as("anna");
    await as("anna");
  } else if (k === "candidates") {
    const anna = await as("anna");
    await anna("people/save", { id: id(2), note: "Сравнить районы" });
    await anna("interests", { id: id(3), action: "skip" });
  } else if (k === "blocked") {
    const a = await as("intro");
    await a("block", { id: id(301) });
  } else if (k === "thread") {
    const a = await as("intro"),
      b = await as("intro2"),
      cid = id(330);
    const history = await (await a("messages?id=" + cid)).json();
    const mid = history.rows[0].id;
    const message = {
      id: cid,
      body: "Удобно сегодня в семь?",
      reply: mid,
      nonce: randomUUID(),
    };
    await a("messages/send", message);
    await a("messages/send", message);
    await a("messages/mark", { id: cid, mid, icon: "👍" });
    await b("messages/send", {
      id: cid,
      body: "Да, договорились",
      nonce: randomUUID(),
    });
    await a("draft", { id: cid, body: "Вернусь с вопросами" });
  } else if (k === "invite" || k === "joined") {
    const a = await as("anna");
    await a("interests", { id: id(2), action: "like" });
    await a("groups/invite", { id: id(2) });
    if (k === "joined") {
      const b = await as("max");
      const group = await (await a("groups")).json();
      await b("groups/respond", { id: group.id, accept: true });
    }
  } else if (k === "complaint") {
    const a = await as("anna");
    await a("reports", {
      kind: "Анкета",
      target: id(2),
      reason: "Другое",
      comment: "Учебная жалоба для проверки модерации",
    });
  } else if (k === "split") {
    const a = await as("flat");
    for (const [method, values] of [
      ["Веса", [2, 3]],
      ["Суммы", [10000, 50001]],
      ["Проценты", [6000, 4000]],
    ] as const) {
      await a("workspace", {
        kind: "Расходы",
        owner: id(401),
        participants: [id(400), id(402)],
        due: new Date().toISOString().slice(0, 10),
        title: "Доли · " + method,
        epoch: 2,
        amount: 60001,
        nonce: randomUUID(),
        method,
        values,
      });
    }
  } else if (k === "settled") {
    const a = await as("home"),
      b = await as("home2");
    const [period] = await (await a("periods")).json();
    const pay = await (
      await b("repayment", {
        recipient: id(304),
        period: period.id,
        amount: 47500,
        nonce: randomUUID(),
      })
    ).json();
    await a("repayment/respond", { id: pay.id, action: "Получено" });
  } else if (k === "scheduled") {
    const owner = await as("owner"),
      team = await as("team"),
      other = await as("team2");
    async function step(who: typeof owner, action: string, slot?: string) {
      const [r] = await (await who("applications?id=" + id(60))).json();
      await who("applications/action", {
        id: r.id,
        version: r.version,
        action,
        slot,
      });
    }
    await step(owner, "Обсудить");
    await step(
      owner,
      "Предложить время",
      new Date(Date.now() + 7 * 86400000).toISOString(),
    );
    await step(team, "Подтвердить");
    await step(other, "Подтвердить");
  }
}
