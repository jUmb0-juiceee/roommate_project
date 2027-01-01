import { features } from "./registry.js";
const $ = (s) => document.querySelector(s);
const box = (title, text) => `<article><h3>${title}</h3>${text}</article>`;
const tab = (heads, rows) =>
  `<div class="scroll"><table><thead><tr>${heads.map((x) => "<th>" + x + "</th>").join("")}</tr></thead><tbody>${rows.map((r) => "<tr>" + r.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
const opt = (k, v, t = false) =>
  `<option value="${k}" ${t ? "selected" : ""}>${v}</option>`;
const num = (name, title, x, min = 0, max = 100) =>
  `<label>${title}<input type="number" id="${name}" min="${min}" max="${max}" value="${x}" required></label>`;
const button = (id, t) =>
  `<button type="button" class="ghost" id="${id}">${t}</button>`;
const fmt = (n) =>
  (n / 100).toLocaleString("ru-RU", { style: "currency", currency: "RUB" });
export function tools(page) {
  return `<div id="tools" aria-live="polite">Загрузка…</div><div class="actions"><button class="ghost" data-action="note:${{ matching: "matching", finance: "expenses", analytics: "analytics", dev: "admin" }[page]}">+ Записать замечание</button></div>`;
}
const labels = [
  "Бюджет",
  "Районы",
  "Даты и срок",
  "Режим сна",
  "Чистота",
  "Гости и шум",
  "Общение",
  "Курение и питомцы",
];
function bind(el, fn, toast) {
  el.onclick = async (ev) => {
    ev.preventDefault();
    el.disabled = true;
    try {
      await fn();
    } catch (err) {
      toast(err.message);
    } finally {
      el.disabled = false;
    }
  };
}
function presets({ S, e }, kind) {
  return `<label>Сохранённые варианты<select id="presets"><option value="">Выберите вариант</option>${S.records
    .filter((r) => r.kind === kind && r.status !== "Архив")
    .map((r) => opt(r.id, e(r.title)))
    .join("")}</select></label>`;
}
function experiment(ctx, kind, feature, data, load) {
  const { S, save, toast, download } = ctx;
  bind(
    $("#keep"),
    async () => {
      const title = prompt("Название локального варианта");
      if (!title?.trim()) return;
      const r = await save(null, {
        kind,
        title,
        feature,
        body: JSON.stringify(data()),
      });
      if ($("#presets")) $("#presets").value = r.id;
      toast("Сохранено в ревизии");
    },
    toast,
  );
  bind(
    $("#export"),
    () => download(feature + ".json", JSON.stringify(data(), null, 2)),
    toast,
  );
  $("#presets").onchange = (ev) => {
    const r = S.records.find((r) => r.id === ev.target.value);
    if (r)
      try {
        load(JSON.parse(r.body));
      } catch {
        toast("Некорректный вариант");
      }
  };
}
const saver =
  button("keep", "Сохранить вариант") + button("export", "Скачать JSON");
async function matching(ctx, root) {
  const { e, post, toast } = ctx;
  const { weights, profiles } = await post("profiles");
  const sample = {
    ...profiles[0],
    name: "Исходная анкета",
    budget: 45000,
    districts: ["Невский"],
    districtRule: "Строго",
    startdate: "2030-01-01",
    enddate: "2030-03-01",
    size: "2 или 3",
    clean: "2",
    cleanRule: "Желательно",
    pet: "Нет",
    pets: "Нельзя",
    social: "По ситуации",
    hidden: [],
    smoke: "Нет",
    low: 0,
  };
  const pool = [
    sample,
    ...[
      ["Близкий бюджет", { budget: 44000, clean: "1" }],
      ["Другой бюджет", { budget: 29000 }],
      ["Общий район", { districts: ["Невский", "Центральный"] }],
      ["Другой район", { districts: ["Центральный"] }],
      ["Другие даты", { startdate: "2031-02-01", enddate: "2031-05-01" }],
      ["С питомцем", { pet: "Да" }],
      ["Строгая чистота", { cleanRule: "Строго", clean: "3" }],
      ["Гибкий режим", { sleep: "Гибкий" }],
      ["Равный балл", {}],
    ].map(([name, d]) => ({ ...sample, ...d, name })),
    ...profiles,
  ];
  const choices = pool
    .map((p, i) => opt(i, (i >= 10 ? "Демо · " : "") + e(p.name)))
    .join("");
  const keys = Object.keys(weights);
  root.innerHTML =
    box(
      "Анкеты для сравнения",
      `<p>Полный перебор выбранных анкет. Меняются только копии. При равенстве баллов сохранён порядок выбора.</p><div class="grid"><label>Исходная анкета<select id="src">${choices}</select></label><label>Первый кандидат<select id="dst">${choices}</select></label></div>
 <div class="grid">${num("budgetA", "Бюджет исходной анкеты, ₽", 45000, 1, 1e7)}${num("budgetB", "Бюджет кандидата, ₽", 44000, 1, 1e7)}</div>
 <details><summary>Все параметры анкет · JSON</summary><div class="grid"><label>Исходная<textarea id="source" rows="12"></textarea></label><label>Кандидат<textarea id="candidate" rows="12"></textarea></label></div></details>
 <details><summary>Дополнительные кандидаты и третий участник</summary><p>Первый отмеченный участник будет третьим в группе.</p><div class="grid">${pool
   .slice(1)
   .map(
     (p, i) =>
       `<label class="inline"><input name="also" type="checkbox" value="${i + 1}" ${i > 0 && i < 9 ? "checked" : ""}>${e(p.name)}</label>`,
   )
   .join("")}</div></details>`,
    ) +
    box(
      "Экспериментальные веса",
      `<div class="grid">${keys.map((k, i) => num("w" + k, labels[i] + " · исходный " + weights[k], weights[k])).join("")}</div>${presets(ctx, "Эксперимент")}<div class="actions"><button id="calc">Сравнить</button>${button("reset", "Вернуть веса")}${saver}</div>`,
    ) +
    '<div id="out"></div>';
  $("#dst").value = "1";
  function copy(from, to, n) {
    const apply = () => {
      const p = pool[+$(from).value];
      $(to).value = JSON.stringify(p, null, 2);
      $(n).value = p.budget;
    };
    $(from).onchange = apply;
    apply();
    $(to).onchange = () => {
      try {
        $(n).value = JSON.parse($(to).value).budget;
      } catch {
        toast("Проверьте JSON");
      }
    };
  }
  copy("#src", "#source", "#budgetA");
  copy("#dst", "#candidate", "#budgetB");
  const parameters = () =>
    Object.fromEntries(keys.map((k) => [k, +$("#w" + k).value]));
  const load = (data) => {
    for (const k of keys) $("#w" + k).value = data[k];
    $("#calc").click();
  };
  experiment(ctx, "Эксперимент", "matching", parameters, load);
  $("#reset").onclick = () => load(weights);
  async function calculate() {
    const source = {
      ...JSON.parse($("#source").value),
      budget: +$("#budgetA").value,
    };
    const second = {
      ...JSON.parse($("#candidate").value),
      budget: +$("#budgetB").value,
    };
    const candidates = [
      second,
      ...Array.from(root.querySelectorAll("[name=also]:checked"))
        .filter(
          (x) => x.value !== $("#dst").value && x.value !== $("#src").value,
        )
        .map((x) => pool[+x.value]),
    ];
    const r = await post("match", {
      source,
      candidates,
      experiment: parameters(),
    });
    const first = r.rows[0];
    const metric = (n) => (n == null ? "—" : n + "%");
    const rows = [...r.rows].sort(
      (a, b) => (a.current || 100) - (b.current || 100),
    );
    const g = r.group;
    $("#out").innerHTML =
      box(
        "Порядок кандидатов",
        tab(
          ["Анкета", "Было", "Место", "Стало", "Место", "Сдвиг", "Исключение"],
          rows.map((x) => [
            e(x.name),
            metric(x.original),
            x.prior || "—",
            metric(x.modified),
            x.current || "—",
            x.current && x.prior ? x.prior - x.current : "—",
            e(x.reason || (!x.current ? "Нет ненулевых весов" : "")),
          ]),
        ),
      ) +
      box(
        "Первая пара · " +
          metric(first.original) +
          " → " +
          metric(first.modified),
        first.reason
          ? e(first.reason)
          : tab(
              ["Критерий", "Совпадение", "Вес", "Опыт"],
              labels.map((label, i) => {
                const b = Object.entries(first.breakdown).find(([k]) =>
                  k.startsWith(
                    [
                      "Бюджет",
                      "Общие районы",
                      "Пересечение",
                      "Режим",
                      "Чистота",
                      "Гости",
                      "Общение",
                      "Курение",
                    ][i],
                  ),
                );
                return [
                  label,
                  b ? metric(b[1]) : "Не учитывается",
                  weights[keys[i]],
                  parameters()[keys[i]],
                ];
              }),
            ),
      ) +
      box(
        "Группа · действующие правила",
        `<p>${g.members.map((m) => e(m.name)).join(" + ")} · ${g.conflict ? "Есть конфликт" : "Состав совместим"}</p><p>Бюджет ${g.budget.toLocaleString("ru-RU")} ₽ · ${e(g.districts.join(", ") || "нет общих районов")} · ${e(g.start)} — ${e(g.end)} · ${g.min}–${g.max} мес.</p><p>Третий для пары · ${r.scores ? r.scores.join("% и ") + "% · минимум " + r.third + "%" : "не выбран или исключён"}</p>`,
      );
  }
  bind($("#calc"), calculate, toast);
  await calculate();
}
async function finance(ctx, root) {
  const { e, post, toast } = ctx;
  const members = ["Анна", "Максим", "Ирина"];
  const people = members.map((n) => opt(n, n)).join("");
  let rows = [
      {
        owner: members[0],
        amount: 95000,
        participants: members.slice(0, 2),
        mode: "Поровну",
        values: [],
      },
    ],
    payments = [],
    undo = [];
  root.innerHTML =
    box(
      "Условный расход",
      `<p>Песочница в копейках. Начальный пример повторяет сумму интернета из демо «Совместный быт». Платежи не выполняются.</p><div class="grid"><label>Плательщик<select id="payer">${people}</select></label>${num("amount", "Сумма, коп.", 100001, 1, 1e9)}<label>Распределение<select id="mode">${["Поровну", "Проценты", "Суммы", "Веса"].map((n) => opt(n, n)).join("")}</select></label></div>
 <div class="actions">${members.map((n) => `<label class="inline"><input name="share" type="checkbox" checked value="${n}">${n}</label>`).join("")}</div>
 <label>Доли через пробел по порядку выбранных участников. Проценты в сотых, суммы в копейках<input id="values" value="3334 3333 3333"></label>
 <div class="actions"><button id="add">Добавить расход</button>${button("undo", "Отменить действие")}${button("empty", "Очистить расчёт")}</div>`,
    ) + '<div id="result"></div>';
  async function update(nextRows, nextPayments, remember = true) {
    const d = await post("finance", {
      members,
      rows: nextRows,
      payments: nextPayments,
    });
    if (remember) undo.push([rows, payments]);
    rows = nextRows;
    payments = nextPayments;
    $("#result").innerHTML =
      box(
        "Распределение",
        tab(
          ["Плательщик", "Сумма", "Метод", "Доли"],
          d.expenses.map((x) => [
            e(x.owner),
            fmt(x.amount),
            e(x.mode),
            x.participants
              .map((p, i) => e(p) + " · " + fmt(x.shares[i]))
              .join("<br>"),
          ]),
        ),
      ) +
      box(
        "Баланс",
        tab(
          ["Участник", "Оплата", "Доля", "До погашений", "Теперь"],
          d.result.summary.map((x, i) => [
            e(x.uid),
            fmt(x.paid),
            fmt(x.share),
            fmt(d.original.summary[i].net),
            fmt(x.net),
          ]),
        ) +
          "<p>Положительный остаток — к получению. Условных переводов: " +
          payments.length +
          ".</p>" +
          (d.result.transfers
            .map(
              (t, i) =>
                `<div class="item"><strong>${e(t.from)} → ${e(t.to)} · ${fmt(t.amount)}</strong>${num("pay" + i, "Копейки", t.amount, 1, t.amount)}${button("settle" + i, "Погасить")}</div>`,
            )
            .join("") || "Все долги погашены"),
      );
    d.result.transfers.forEach((t, i) =>
      bind(
        $("#settle" + i),
        () => {
          const amount = +$("#pay" + i).value;
          if (amount < 1 || amount > t.amount)
            throw Error("Укажите сумму в пределах долга");
          return update(rows, [...payments, { ...t, amount }]);
        },
        toast,
      ),
    );
  }
  bind(
    $("#add"),
    () =>
      update(
        [
          ...rows,
          {
            owner: $("#payer").value,
            amount: +$("#amount").value,
            participants: Array.from(
              root.querySelectorAll("[name=share]:checked"),
            ).map((el) => el.value),
            mode: $("#mode").value,
            values:
              $("#mode").value === "Поровну"
                ? []
                : $("#values").value.trim().split(/\s+/).map(Number),
          },
        ],
        payments,
      ),
    toast,
  );
  bind(
    $("#undo"),
    () => {
      if (undo.length) {
        const [r, p] = undo.pop();
        return update(r, p, false);
      }
      toast("Нет действий для отмены");
    },
    toast,
  );
  bind($("#empty"), () => update([], []), toast);
  await update(rows, payments, false);
}
async function analytics(ctx, root) {
  const { e, post, toast, editor } = ctx;
  const events = await post("events");
  const names = [
    "Регистрация",
    "Анкета",
    "Интерес",
    "Взаимность",
    "Сообщение",
    "Создание группы",
    "Вступление",
    "Просмотр",
    "Погашение",
  ];
  root.innerHTML =
    box(
      "Синтетическая воронка",
      `<p>Учебная выборка · 24 вымышленных субъекта, две когорты 1 и 15 января 2026 года. Даты ограничивают первое событие. Следующие шаги учитываются в пределах окна. Наблюдения заканчиваются 18 января, более длинные окна могут быть неполными.</p>
 <div class="grid"><label>Начало<input type="date" value="2026-01-01" id="from"></label><label>Конец<input type="date" value="2026-01-31" id="to"></label>${num("days", "Окно, дней", 2, 1, 90)}</div>
 <label>События по порядку · номера через пробел<input id="steps" value="1 2 3 4 5"></label>
 ${presets(ctx, "Метрика")}<div class="actions"><button id="count">Рассчитать</button>${saver}${button("ask", "Задать вопрос")}</div>`,
    ) +
    '<div id="funnel"></div>' +
    box(
      "События в подготовленных сценариях",
      '<p>Реальные операции с демонстрационными аккаунтами. Считаются отдельно от учебной воронки и основной базы.</p><button id="counters">Обновить счётчики</button><div id="counts"></div>',
    ) +
    box(
      "Каталог событий · сервер v1",
      events
        .map((event, i) => {
          const f = features.find((f) => f.events.includes(event));
          return `<details><summary>${i + 1}. ${names[i]} · ${e(event)}</summary><p>${e(f.rule)}</p><a href="#feature/${f.id}">${e(f.title)} →</a><p>${i < 5 ? "Проверка последовательности в tests/analytics.spec.ts" : "Проверка записи события при первичной подготовке в lab/smoke.mjs."}</p></details>`;
        })
        .join(""),
    );
  $("#counters").onclick = async function () {
    this.disabled = true;
    try {
      const rows = await post("counters");
      $("#counts").innerHTML = rows.length
        ? tab(
            ["Сценарий", "Событие", "Количество"],
            rows.map((r) => [e(r.id), e(r.name), r.n]),
          )
        : "Событий пока нет. Подготовьте сценарий переписки с ответом.";
    } catch (error) {
      toast(error.message);
    } finally {
      this.disabled = false;
    }
  };
  const data = () => ({
    from: $("#from").value,
    to: $("#to").value,
    days: +$("#days").value,
    steps: $("#steps")
      .value.trim()
      .split(/\s+/)
      .map((i) => events[Number(i) - 1]),
  });
  async function run() {
    const rows = await post("funnel", data());
    const percent = (n, d) => (d ? ((n * 100) / d).toFixed(1) + "%" : "—");
    $("#funnel").innerHTML = box(
      "Прохождение по порядку",
      tab(
        [
          "Шаг",
          "События за даты",
          "Уникальные в цепочке",
          "От предыдущего",
          "От начала",
          "Потери",
        ],
        rows.map((r, i) => {
          const prev = rows[i - 1]?.users ?? r.users;
          return [
            names[events.indexOf(r.name)],
            r.events,
            r.users,
            percent(r.users, prev),
            percent(r.users, rows[0].users),
            prev - r.users,
          ];
        }),
      ) +
        rows
          .map(
            (r) =>
              `<div class="item"><span>${names[events.indexOf(r.name)]}</span><progress max="${rows[0].users || 1}" value="${r.users}"></progress><b>${r.users}</b></div>`,
          )
          .join(""),
    );
  }
  experiment(ctx, "Метрика", "analytics", data, (p) => {
    $("#from").value = p.from;
    $("#to").value = p.to;
    $("#days").value = p.days;
    $("#steps").value = p.steps.map((k) => events.indexOf(k) + 1).join(" ");
    $("#count").click();
  });
  bind($("#count"), run, toast);
  $("#ask").onclick = () =>
    editor({
      kind: "Вопрос",
      feature: "analytics",
      event: data().steps.join(", "),
    });
  await run();
}
async function dev({ S, e }, root) {
  root.innerHTML = box(
    "Техническое состояние",
    tab(
      ["Компонент", "Состояние"],
      [
        ["Контроллер", e(S.version)],
        ["PostgreSQL", "Маркер подтверждён"],
        ["Next.js", S.web ? "Доступен" : "Недоступен"],
        ["API", S.ready ? "Готов" : "Нет активного сценария"],
        ["Worker", "Встроен в API · отдельная проверка не выполнялась"],
        ["Медиа", "Локальный том с каталогами по сценариям"],
        ["Мониторинг", "Отдельный профиль roommate-scale · не опрашивается"],
        [
          "Тесты",
          "Срез v0.8 · 7439979 · Vitest 144, Playwright 42, строки 18,14%",
        ],
      ],
    ),
  );
  if (!S.ready) return;
  const spec = await (await fetch("/api/docs-json")).json();
  const ops = Object.entries(spec.paths).flatMap(([path, v]) =>
    Object.entries(v).map(([method, r]) => ({ path, method, ...r })),
  );
  root.innerHTML += box(
    "API v1 · " + ops.length + " операций",
    `<a href="/api/docs" target="_blank" rel="noopener">Открыть Swagger ↗</a><p>Описано успешных ответов с содержимым · ${ops.filter((r) => r.responses["200"]?.content).length}.</p><label>Поиск по API<input id="find" type="search" placeholder="Например, messages"></label><div id="ops"></div>`,
  );
  const refresh = () => {
    $("#ops").innerHTML = ops
      .filter((o) =>
        o.summary.toLowerCase().includes($("#find").value.toLowerCase()),
      )
      .map(
        (o) =>
          `<details><summary>${e(o.summary)}</summary>${features
            .filter((f) => f.api.includes(o.path.slice(8)))
            .map(
              (f) => `<a class="tag" href="#feature/${f.id}">${e(f.title)}</a>`,
            )
            .join(
              "",
            )}<pre>${e(JSON.stringify({ input: o.requestBody || o.parameters, response: o.responses["200"] }, null, 2))}</pre></details>`,
      )
      .join("");
  };
  $("#find").oninput = refresh;
  refresh();
}
export function bindTools(page, ctx) {
  const root = $("#tools");
  if (root)
    ({ matching, finance, analytics, dev })[page](ctx, root).catch((err) => {
      root.textContent = "Не удалось загрузить расчёт. " + err.message;
    });
}
