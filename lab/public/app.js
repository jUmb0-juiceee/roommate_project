import {
  features as F,
  journeys as J,
  modules,
  byId,
  linked,
  brief,
} from "./registry.js";
import { tools, bindTools } from "./tools.js";
const root = document.querySelector("#lab");
const nav = {
  home: "Обзор",
  catalog: "Каталог функций",
  journeys: "Пути пользователей",
  demo: "Демо-сценарии",
  review: "Доска ревизии",
  decisions: "Решения",
  matching: "Совместимость",
  finance: "Финансы",
  rules: "Бизнес-правила",
  analytics: "Аналитика",
  dev: "Разработка",
};
const paths = [
  "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "M3 4h7v16H3z M14 4h7v7h-7z M14 15h7 M14 19h7",
  "M6 4a2 2 0 1 1-4 0a2 2 0 1 1 4 0 M6 4h11a4 4 0 0 1 0 8H7a4 4 0 0 0 0 8h13l-3-3m3 3-3 3",
  "M4 3h16v18H4z M10 8l6 4-6 4z",
  "M4 4h16v16H4z M8 8v8 M12 8v5 M16 8v3",
  "M4 13l5 5L21 6",
  "M14 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0 M22 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0",
  "M3 6h18v14H3z M3 6l14-3v3 M21 11h-7v4h7",
  "M4 4h6q2 0 2 2q0-2 2-2h6v15h-6q-2 0-2 2q0-2-2-2H4z M12 6v14",
  "M4 20v-6 M10 20V4 M16 20V9 M22 20V6",
  "M7 6l-6 6 6 6 M17 6l6 6-6 6 M14 3l-4 18",
];
const icon = (i) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[i]}"/></svg>`;
const e = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const btn = (a, t, c = "", attrs = "") =>
  `<button class="${c}" data-action="${e(a)}" ${attrs}>${e(t)}</button>`;
const link = (h, t, c = "") => `<a href="#${e(h)}" class="${c}">${e(t)}</a>`;
const options = (items, v) =>
  items
    .map((x) => `<option ${x === v ? "selected" : ""}>${e(x)}</option>`)
    .join("");
const field = (key, label, values, v) =>
  `<label>${label}<select name="${key}">${options(values, v)}</select></label>`;
const date = (t) =>
  new Date(t).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
const join = (xs) => xs.filter(Boolean).join("");
const tag = (s, c = "") => `<span class="tag ${c}">${e(s)}</span>`;
let S, page, id;

const selected = new Set();
const votes = () => S.records.filter((r) => r.kind === "Ревизия");
const verdict = (f) =>
  votes().find((v) => v.feature === f)?.verdict || S.statuses[0];
const notes = () => S.records.filter((r) => r.kind !== "Ревизия");
const demo = (id) => S.scenarios.find((s) => s.id === id);
const ready = (id) => S.prepared.find((p) => p.id === id);
const questionFeatures = [
  "profile",
  "matching",
  "intro",
  "third",
  "votes",
  "calendar",
  "debt",
  "visit",
  "replace",
  "analytics",
];
const allQuestions = () =>
  [
    ...S.questions,
    "Ограничить ли группу тремя жильцами?",
    "Что бывший участник может видеть после замены?",
    "С какого момента начинается новый период проживания?",
    "Как согласовывать спорный расход?",
    "Как учитывать удержания из залога?",
    "Какое действие считать успешным подбором?",
    "Как запрашивать согласие на необязательный сбор событий?",
  ].map((q, i) => ({
    title: q.split("?")[0].replace(/^\d+\. /, "") + "?",
    body: q,
    feature: [
      ...questionFeatures,
      "group",
      "periods",
      "life",
      "expenses",
      "bond",
      "matching",
      "analytics",
    ][i],
    kind: "Решение",
    subject: "Вопрос " + (i + 1),
  }));
const questions = () =>
  allQuestions().filter(
    (q) =>
      !notes().some((n) => n.subject === q.subject && n.kind === "Решение"),
  );
function download(name, data) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
let timer;
function toast(t) {
  const el = document.querySelector("#toast");
  el.textContent = t;
  clearTimeout(timer);
  timer = setTimeout(() => (el.textContent = ""), 4500);
}
async function post(path, data = {}) {
  const res = await fetch("/lab/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-product-lab": "1" },
    body: JSON.stringify(data),
  });
  if (res.status === 401) {
    location.reload();
    throw Error("Войдите снова");
  }
  if (!res.ok)
    throw Error(
      res.status === 409
        ? "Состояние изменилось или операция недоступна. Обновите страницу."
        : "Проверьте заполнение полей и формат данных.",
    );
  return res.json();
}
const count = (rows, p) => rows.filter(p).length;
const item = (f) =>
  `<a class="item" href="#feature/${f.id}"><span><small>${f.module}</small><strong>${e(f.title)}</strong></span>${tag(verdict(f.id), verdict(f.id) === S.statuses[0] ? "" : "good")}<b>↗</b></a>`;
function home() {
  const done = count(F, (f) => !S.statuses.slice(0, 2).includes(verdict(f.id)));
  const unseen = count(F, (f) => verdict(f.id) === S.statuses[0]);
  const open = count(
    notes(),
    (n) =>
      !["Закрыто", "Архив", "Принято"].includes(n.status) &&
      n.kind !== "Решение",
  );
  const last = byId(votes()[0]?.feature) ?? byId("matching");
  const pct = Math.round((100 * done) / F.length);
  const stat = (v, k, path, i) =>
    `<a class="stat" href="#${path}">${icon(i)}<strong>${v}</strong>${k}</a>`;
  return `<section class="hero"><div><small>ПРОДУКТОВАЯ РЕВИЗИЯ · V0.9</small><h2>${votes().length ? "Продолжить изучение" : "С чего начать?"}</h2><p>${votes().length ? e(last.title) : "Откройте подбор соседей, проверьте его от лица Анны и запишите, что стоит изменить."}</p>${link("feature/" + last.id, votes().length ? "Вернуться к функции →" : "Изучить подбор →", "button mint")}</div><div class="ring" style="--pct:${pct}%"><div><strong>${done} <i>/ ${F.length}</i></strong><span>изучено</span></div></div></section>
 <div class="stats">${stat(unseen, "Не изучено", "catalog/new", 1)}${stat(open, "Открытые записи", "review", 4)}${stat(
   count(notes(), (r) => r.kind === "Решение" && r.status === "Принято"),
   "Решения приняты",
   "decisions",
   5,
 )}${stat(S.scenarios.length, "Сценарии", "demo", 3)}</div>
 <div class="columns"><article><div class="row"><h3>Модули продукта · ${modules.length}</h3>${link("catalog", "Все функции →")}</div>${join(
   modules.map((m, i) => {
     const fs = F.filter((f) => f.module === m),
       n = count(fs, (f) => !S.statuses.slice(0, 2).includes(verdict(f.id)));
     return `<a class="item" href="#catalog/${i}"><strong>${m}</strong><progress value="${n}" max="${fs.length}"></progress><small>${n} / ${fs.length}</small></a>`;
   }),
 )}</article><div><article><h3>Быстрые проверки</h3>${join(["chat", "visit", "home", "deposit"].map((k) => demoLink(demo(k))))}${link("demo", "Все сценарии →")}</article>
 <article><h3>Вопросы владельцу</h3><p>${questions().length} исходных вопросов без записи о решении</p>${link("decisions", "Перейти к обсуждению →")}</article></div></div>`;
}
const demoLink = (s) =>
  `<a class="item" href="#demo/${s.id}"><span><small>${s.actors.map((x) => x.login).join(" · ")}</small><strong>${e(s.title)}</strong></span><b>→</b></a>`;
const bar = (search, fields) =>
  `<form id="filters" class="filters"><label>Поиск<input type="search" name="q" placeholder="${search}"></label>${fields}<button type="reset" class="ghost">Сбросить</button></form><div id="results"></div>`;
const filter = (k, name, list, v) =>
  field(k, name, ["Все", ...new Set(list)], v);
function catalog() {
  return bar(
    "Название, правило или API",
    filter("m", "Модуль", modules, modules[id]) +
      filter(
        "role",
        "Роль",
        F.map((f) => f.role),
      ) +
      filter(
        "journey",
        "Путь",
        J.map((j) => j.title),
      ) +
      filter(
        "status",
        "Ревизия",
        S.statuses,
        id === "new" ? S.statuses[0] : null,
      ) +
      filter("extra", "Связи", [
        "С заметками",
        "Без заметок",
        "С событиями",
        "Без событий",
        "Демо готово",
      ]) +
      filter("priority", "Приоритет", ["P0", "P1", "P2", "P3"]),
  );
}
const section = (k, t) =>
  `<div class="prop"><small>${e(k)}</small><div>${t}</div></div>`;
function feature(f) {
  const s = demo(f.demo),
    v = votes().find((n) => n.feature === f.id);
  return `${link("catalog", "← Каталог функций")}<div class="columns top"><article><div class="row">${tag(f.module)}${tag("Реализовано", "good")}</div><h2>${f.title}</h2><p>${e(f.rule)}</p>
 ${section("Роль · экран", e(f.role) + " · /" + e(f.path))}
 ${section("Исходное состояние", e(s.expected) + demoLink(s))}
 <div class="actions">${btn("open:" + f.id, "Открыть в ROOMMATE ↗")}${link("demo/" + s.id, "Выбрать участника", "button ghost")}</div>
 ${section("Пути и зависимости", join(linked(f.id).map((j) => link("journeys/" + j.id, j.title, "tag"))))}
 ${section("Аналитика", f.events.length ? f.events.join(", ") : "Нет привязанного события")}
 <details><summary>Технические связи</summary>${section("API v1", f.api.join(", "))}${section("Код", f.files.join("<br>"))}${section("Таблицы", f.tables)}${section("Связанный тест по теме", f.test)}${link("dev", "Контракты API →")}</details></article>
 <div><article><h3>Ваше заключение</h3>${field("verdict", "Статус проверки", S.statuses, verdict(f.id))}<div class="actions">${btn("verdict", "Сохранить статус")}</div>${v ? `<small>${date(v.updated)} · ${e(v.version.slice(0, 7))}</small>` : ""}</article>
 <article><h3>Записи по функции</h3>${btn("note:" + f.id, "+ Замечание", "ghost")} ${btn("decision:" + f.id, "+ Решение", "ghost")}${join(
   notes()
     .filter((n) => n.feature === f.id)
     .map(card),
 )}</article></div></div>`;
}
function demos() {
  const s = demo(id);
  return `<p>Изолированные копии ROOMMATE · данные вымышлены. Одновременно открыт один сценарий. Закройте вкладки прежнего сценария перед переключением.</p>
 ${
   s
     ? `<article>${link("demo", "← Все сценарии")}<h2>${s.title}</h2><p>${e(s.expected)}</p>${tag(S.active === id ? "Активен" : ready(id) ? "Подготовлен" : "Не подготовлен", "good")} ${tag("Фикстура v1")}
 <div class="actions">${btn("prepare:" + id, S.active === id ? "Открыть вход ↗" : "Подготовить")}${ready(id) ? btn("check:" + id, "Проверить", "ghost") + btn("reset:" + id, "Восстановить", "ghost") + btn("clear:" + id, "Очистить", "danger") : ""}</div><div id="facts"></div>
 ${join(s.actors.map((x) => `<div class="item"><span><strong>${x.login}@room.test</strong><small>${x.role === "admin" ? "Администратор" : x.role === "moderator" ? "Модератор" : x.login === "owner" ? "Владелец жилья" : "Участник"} · /${e(x.path)}</small></span>${btn("login:" + x.login, "Войти ↗")}</div>`))}
 <p>Демо-пароль <code>Roommate!2026</code>. Смена аккаунта действует во всех вкладках этого браузера.</p>${id === "start" ? btn("register", "Открыть регистрацию") : ""}<h3>Функции</h3>${join(F.filter((f) => f.demo === id).map(item))}</article>`
     : `<div class="grid">${join(S.scenarios.map((x) => `<article>${tag(x.id === S.active ? "Активен" : ready(x.id) ? "Подготовлен" : "Новый", ready(x.id) ? "good" : "")}${demoLink(x)}<p>${x.expected}</p>${link("demo/" + x.id, "К участникам →")}</article>`))}</div>`
 }`;
}
const journeys = () =>
  join(
    J.filter((j) => !id || id === j.id).map(
      (j) =>
        `<article><small>ПУТЬ ${j.id}</small><h3>${j.title}</h3><div class="actions">${j.steps.map((k) => link("feature/" + k, byId(k).title, "tag good")).join(" → ")}</div><p>${j.branch}</p>${link("demo/" + byId(j.steps[0]).demo, "Исходный сценарий →")} ${btn("journey:" + j.id, "+ Замечание", "ghost")}</article>`,
    ),
  );
function card(n) {
  const f = byId(n.feature);
  return `<article class="note"><div class="row"><label class="inline"><input type="checkbox" class="pick" value="${n.id}" ${selected.has(n.id) ? "checked" : ""}>${tag(n.priority, n.priority === "P0" ? "warn" : "")} ${tag(n.kind)}</label>${tag(n.status, "good")}</div><h3>${e(n.title)}</h3><p>${e(n.body)}</p>${n.decision ? section("Решение / изменение", e(n.decision)) : ""}<small>${f ? link("feature/" + f.id, f.title) : "Нет в реестре · " + e(n.feature)} · ${date(n.updated)} · v${n.revision} · ${e(n.version.slice(0, 7))}</small><div class="actions">${btn("edit:" + n.id, "Изменить", "ghost")}${btn("archive:" + n.id, n.status === "Архив" ? "Вернуть" : "В архив", "ghost")}${btn("history:" + n.id, "История", "ghost")}</div></article>`;
}
const exportBar = () =>
  `<div class="actions">${btn("note:matching", "+ Замечание")}${btn("decision:matching", "+ Решение", "ghost")}${btn("brief", "Задание для Codex", "ghost")}${btn("backup", "Скачать ревизию", "ghost")}<label class="button ghost">Импорт JSON<input type="file" id="import" accept=".json" hidden></label></div>`;
function board() {
  return (
    exportBar() +
    bar(
      "Текст, тема или задача",
      filter("m", "Модуль", modules) +
        filter(
          "kind",
          "Тип",
          S.kinds.slice(0, -1),
          page === "decisions" ? "Решение" : undefined,
        ) +
        filter("status", "Статус", S.states) +
        filter("priority", "Приоритет", ["P0", "P1", "P2", "P3"]) +
        field("sort", "Сортировка", [
          "Сначала новые",
          "Приоритет",
          "По модулю",
        ]),
    ) +
    (page === "decisions"
      ? `<article><h3>Вопросы для обсуждения</h3>${join(questions().map((q) => `<div class="item"><strong>${e(q.title)}</strong>${btn("question:" + q.subject.split(" ")[1], "Обсудить", "ghost")}</div>`))}</article>`
      : "")
  );
}
function filterResults() {
  const el = document.querySelector("#filters");
  if (!el) return;
  const x = Object.fromEntries(new FormData(el));
  const hasText = (o) =>
    JSON.stringify(o).toLowerCase().includes(x.q.trim().toLowerCase());
  const eq = (k, v) => x[k] === "Все" || x[k] === v;
  const target = document.querySelector("#results");
  if (page === "catalog") {
    const rows = F.filter((f) => {
      const ns = notes().filter((n) => n.feature === f.id);
      return (
        hasText(f) &&
        eq("m", f.module) &&
        eq("role", f.role) &&
        eq("status", verdict(f.id)) &&
        (x.journey === "Все" ||
          linked(f.id).some((j) => j.title === x.journey)) &&
        (x.priority === "Все" || ns.some((n) => n.priority === x.priority)) &&
        (x.extra === "Все" ||
          [
            ns.length ? "С заметками" : "Без заметок",
            f.events.length ? "С событиями" : "Без событий",
            ready(f.demo) ? "Демо готово" : "",
          ].includes(x.extra))
      );
    });
    target.innerHTML = `<article><div class="row"><h3>Функции · ${rows.length}</h3>${btn("map", "Карта JSON", "ghost")}</div>${join(rows.map(item))}</article>`;
  } else {
    const rows = notes().filter(
      (n) =>
        hasText(n) &&
        eq("m", byId(n.feature)?.module) &&
        eq("kind", n.kind) &&
        eq("priority", n.priority) &&
        eq("status", n.status),
    );
    if (x.sort === "Приоритет")
      rows.sort((a, b) => a.priority.localeCompare(b.priority));
    const group = (n) => byId(n.feature)?.module || "Нет в реестре";
    target.innerHTML = rows.length
      ? x.sort === "По модулю"
        ? join(
            [...new Set(rows.map(group))].map(
              (m) =>
                `<h3>${m}</h3>` +
                join(rows.filter((n) => group(n) === m).map(card)),
            ),
          )
        : join(rows.map(card))
      : "<article>Записей пока нет. Создайте замечание или измените фильтр.</article>";
  }
}
const modal = (html) => {
  const el = document.querySelector("dialog");
  el.innerHTML = btn("close", "Закрыть ×", "ghost close") + html;
  el.showModal();
  return el;
};
const textFields = {
  body: "Описание / контекст",
  actual: "Сейчас",
  decision: "Желаемое изменение или решение владельца",
  reason: "Обоснование",
  options: "Варианты",
  acceptance: "Критерии приёмки",
  impact: "Последствия для БД, алгоритма, тестов и аналитики",
  dependencies: "Зависимые функции",
  subject: "Объект / экран",
  page: "Адрес страницы",
  journey: "Пользовательский путь",
  rule: "Бизнес-правило",
  event: "Событие",
  task: "Техническая задача",
};
function editor(n) {
  const f = byId(n.feature);
  const input = (k) =>
    `<label>${textFields[k]}<textarea name="${k}" maxlength="6000" rows="2">${e(n[k])}</textarea></label>`;
  const el =
    modal(`<h2>${n.id ? "Изменить запись" : "Новая запись"}</h2><form id="edit"><label>Название или вопрос<input name="title" value="${e(n.title)}" maxlength="200" required></label>
 <div class="grid"><label>Функция<select name="feature">${!f ? `<option value="${e(n.feature)}">Отсутствует в реестре</option>` : ""}${join(F.map((x) => `<option value="${x.id}" ${x.id === n.feature ? "selected" : ""}>${x.title}</option>`))}</select></label>${field("kind", "Тип", S.kinds.slice(0, -1), n.kind)}${field("priority", "Приоритет", ["P0", "P1", "P2", "P3"], n.priority || "P2")}${field("status", "Статус", S.states, n.status)}</div>
 ${input("body")}${input("decision")}${input("acceptance")}<details ${n.kind === "Решение" ? "open" : ""}><summary>Контекст, связи и последствия</summary>${join(
   Object.keys(textFields)
     .filter((k) => !["body", "decision", "acceptance"].includes(k))
     .map(input),
 )}</details>
 <button>Сохранить</button></form>`);
  el.querySelector("form").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(ev.target));
      await save(n, data);
      el.close();
      location.hash = data.kind === "Решение" ? "decisions" : "review";
      toast("Запись сохранена");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function save(n, data) {
  const result = await post("save", {
    id: n?.id,
    revision: n?.revision ?? 0,
    data,
  });
  S.records = [result, ...S.records.filter((r) => r.id !== result.id)];
  render();
  return result;
}
function exportBrief() {
  const rows = notes().filter((r) => selected.has(r.id));
  if (!rows.length) return toast("Отметьте записи флажками на доске");
  const md = brief(rows);
  const d = modal(
    `<h2>Задание для Codex</h2><textarea readonly rows="15">${e(md)}</textarea><div class="actions">${btn("copy", "Копировать")}${btn("md", "Скачать Markdown", "ghost")}${btn("txt", "Скачать TXT", "ghost")}</div>`,
  );
  d.querySelector('[data-action="copy"]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(md);
      toast("Скопировано");
    } catch {
      d.querySelector("textarea").select();
    }
  };
  for (const ext of ["md", "txt"])
    d.querySelector('[data-action="' + ext + '"]').onclick = () =>
      download("ROOMMATE." + ext, md);
}
async function scenario(id, op = "prepare") {
  const row = ready(id);
  if (
    ["reset", "clear"].includes(op) &&
    !window.confirm(
      (op === "reset" ? "Восстановить" : "Очистить") +
        " «" +
        demo(id).title +
        "»? Все изменения и файлы этого сценария будут потеряны. Ревизия и другие сценарии сохранятся.",
    )
  )
    return;
  toast("Проверяю сценарий…");
  const r = await post("scenario", {
    op,
    id,
    confirm: row ? [op, id, row.created].join(":") : undefined,
  });
  S = await post("state");
  render();
  const msg = r.cleared
    ? "Сценарий очищен"
    : (r.ok ? "Проверка пройдена" : "Исходное состояние изменено") +
      " · аккаунты " +
      r.accounts +
      " · расходы " +
      r.expenses +
      " · миграции " +
      r.migrations;
  toast(msg);
  const facts = document.querySelector("#facts");
  if (facts) facts.textContent = msg;
}
async function enter(k, login, target) {
  const w = window.open("about:blank", "_blank");
  try {
    if (S.active !== k) await scenario(k);
    const r = await post("enter", { id: k, login });
    const path = target ? "/" + target : r.path;
    if (w) {
      w.opener = null;
      w.location.replace(path);
    } else location.assign(path);
  } catch (error) {
    w?.close();
    throw error;
  }
}
async function action(a, k) {
  const n = S.records.find((x) => x.id === k);
  switch (a) {
    case "close":
      return document.querySelector("dialog").close();
    case "logout":
      await post("logout");
      return location.reload();
    case "map":
      return download(
        "features.json",
        JSON.stringify({ features: F, journeys: J }, null, 2),
      );
    case "backup":
      return download(
        "review-" + Date.now() + ".json",
        JSON.stringify(await post("backup"), null, 2),
      );
    case "brief":
      return exportBrief();
    case "note":
    case "decision":
      return editor({
        feature: k,
        kind: a === "note" ? "UX" : "Решение",
        page: "/" + byId(k).path,
      });
    case "question":
      return editor(allQuestions()[Number(k) - 1]);
    case "journey": {
      const j = J.find((j) => j.id === k);
      return editor({ feature: j.steps[0], kind: "UX", journey: j.title });
    }
    case "edit":
      return editor(n);
    case "history": {
      const b = await post("backup");
      return modal(
        "<h2>История</h2>" +
          join(
            [...b.history, n]
              .filter((x) => x.id === k)
              .map(
                (x) =>
                  "<details><summary>" +
                  date(x.updated) +
                  " · " +
                  e(x.title) +
                  "</summary><pre>" +
                  e(JSON.stringify(x, null, 2)) +
                  "</pre></details>",
              ),
          ),
      );
    }
    case "archive": {
      const data = { ...n };
      for (const k of ["revision", "id", "created", "updated", "version"])
        delete data[k];
      return save(n, {
        ...data,
        status: n.status === "Архив" ? "Открыто" : "Архив",
      });
    }
    case "verdict":
      await save(
        votes().find((v) => v.feature === id),
        {
          feature: id,
          title: byId(id).title,
          verdict: document.querySelector('[name="verdict"]').value,
          kind: "Ревизия",
        },
      );
      return toast("Статус сохранён");
    case "open": {
      const f = byId(k),
        s = demo(f.demo);
      const who =
        {
          owner: "owner",
          import: "owner",
          help: "former",
          moderation: "moderator",
          life: "home",
          preferences: "anna",
          group: "anna",
          third: "pair",
          replace: "flat",
          profile: "anna",
          expenses: "home",
          chat: "intro",
          media: "intro",
        }[k] || s.actors[0].login;
      if (k === "auth") return (location.hash = "demo/start");
      return enter(s.id, who, f.path);
    }
    case "login":
      return enter(id, k);
    case "prepare":
      if (S.active === k) return window.open("/login", "_blank", "noopener");
      return scenario(k);
    case "reset":
    case "clear":
    case "check":
      return scenario(k, a);
    case "register":
      if (S.active !== "start") await scenario("start");
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-roommate": "1" },
        body: "{}",
      });
      return location.assign("/register");
    case "refresh":
      S = await post("state");
      return render();
  }
}
function render() {
  [page, id] = location.hash.slice(1).split("/");
  if (!Object.hasOwn(nav, page) && !(page === "feature" && byId(id)))
    page = "home";
  const display = page === "feature" ? "catalog" : page;
  const counts = {
    catalog: F.length,
    demo: S.scenarios.length,
    review: notes().length,
  };
  root.innerHTML = `<aside><a class="brand" href="#home"><span>R</span> ROOMMATE</a><small>PRODUCT LAB <b>0.9</b></small>
 <nav>${join(Object.keys(nav).map((k, i) => ([1, 4, 6, 10].includes(i) ? "<hr>" : "") + `<a href="#${k}" ${display === k ? 'aria-current="page"' : ""}>${icon(i)}${nav[k]}${counts[k] !== undefined ? "<small>" + counts[k] + "</small>" : ""}</a>`))}</nav>
 <footer><small>Только на этом компьютере</small><code>${e(S.version.slice(0, 8))}</code>${btn("logout", "Выйти", "ghost")}</footer></aside>
 <main><header><div><small>ROOMMATE / PRODUCT LAB</small><h1>${nav[display]}</h1></div><div class="actions">${tag(S.ready && S.web ? "●  Лаборатория работает" : "●  Лаборатория · нет API", S.ready && S.web ? "good" : "warn")}${btn("refresh", "Обновить", "ghost")}</div></header>
 <div id="view"></div><dialog></dialog></main>`;
  const view = document.querySelector("#view");
  const views = {
    home,
    catalog,
    feature: () => feature(byId(id)),
    demo: demos,
    journeys,
    review: board,
    decisions: board,
    rules: () =>
      `<p>Действующие ограничения. Изменения обсуждаются на доске и не применяются автоматически.</p>` +
      join(
        F.map(
          (f) =>
            `<article><small>${f.module}</small><h3>${link("feature/" + f.id, f.title)}</h3><p>${e(f.rule)}</p>${btn("decision:" + f.id, "Обсудить", "ghost")}</article>`,
        ),
      ),
  };
  view.innerHTML = Object.hasOwn(views, page) ? views[page]() : tools(page, S);
  const form = document.querySelector("#filters");
  if (form) {
    form.oninput = filterResults;
    form.onsubmit = (ev) => ev.preventDefault();
    form.onreset = () => setTimeout(filterResults);
    filterResults();
  }
  bindTools(page, { S, e, post, toast, download, save, editor });
}
root.onclick = async (ev) => {
  const b = ev.target.closest("[data-action]");
  if (!b) return;
  b.disabled = true;
  try {
    await action(...b.dataset.action.split(":"));
  } catch (err) {
    toast(err.message);
  } finally {
    b.disabled = false;
  }
};
root.onchange = async (ev) => {
  const el = ev.target;
  if (el.matches(".pick")) {
    if (el.checked) selected.add(el.value);
    else selected.delete(el.value);
  }
  if (el.id === "import") {
    try {
      const f = el.files[0];
      if (!f) return;
      if (f.size > 8000000) throw Error("Файл больше 8 МБ");
      const payload = JSON.parse(await f.text()),
        result = await post("preview", payload);
      if (
        confirm(
          "Добавить " +
            result.imported +
            " записей? Конфликтов ID или статуса: " +
            result.conflicts +
            ". Существующие записи останутся без изменений.",
        )
      ) {
        await post("restore", payload);
        S = await post("state");
        render();
        toast("Импорт завершён");
      }
    } catch {
      toast(
        "Не удалось импортировать. Проверьте версию, размер и конфликты статусов.",
      );
    } finally {
      el.value = "";
    }
  }
};
window.onhashchange = () => {
  render();
  scrollTo(0, 0);
};
export async function start() {
  S = await post("state");
  render();
}
