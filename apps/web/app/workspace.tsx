import { useBalance } from "./ui";
import { useState, useRef } from "react";
import { Act, List, Data, Form, useAction, useData, flash } from "./ui";
import { categories, modes } from "../../../packages/contracts/ledger";
export const money = (n: number) =>
  (n / 100).toLocaleString("ru", { minimumFractionDigits: 2 }) + " ₽";
const ideas: Record<string, string[]> = {
  Инвентарь: ["Стол", "Холодильник", "Инструменты"],
  Проблемы: ["Протечка", "Нет интернета", "Ремонт"],
  Задачи: [
    "Найти жильё",
    "Уточнить условия",
    "Организовать просмотр",
    "Составить вопросы",
  ],
  Правила: [
    "Тишина",
    "Гости",
    "Уборка",
    "Кухня",
    "Ванная",
    "Общие продукты",
    "Хранение вещей",
    "Животные",
    "Курение",
    "Общие покупки",
    "Техника",
    "Конфликты",
    "Выезд",
  ],
  Переезд: [
    "Дата въезда",
    "Мебель",
    "Кухня",
    "Техника",
    "Бельё",
    "Инструменты",
    "Уборка",
  ],
  Обязанности: ["Мытьё полов", "Мусор", "Ванная", "Посуда"],
  Расходы: [
    "Аренда",
    "Коммунальные услуги",
    "Интернет",
    "Бытовая химия",
    "Продукты",
    "Мебель",
    "Техника",
    "Ремонт",
    "Прочее",
  ],
  Покупки: ["Средства уборки", "Общие продукты", "Мебель"],
  Голосования: ["Какой объект смотрим?", "Когда переезжаем?"],
};
export function Agenda() {
  const q = useData<Data[]>("agenda", true);
  const [type, set] = useState("");
  return (
    <details>
      <summary>Календарь · ближайшие события</summary>
      {q.error?.message}
      <select aria-label="Тип события" onChange={(e) => set(e.target.value)}>
        <option value="">Все события</option>
        {Array.from(new Set(q.data?.map((x) => x.kind))).map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      {q.data
        ?.filter((x) => !type || x.kind === type)
        .map((x) => (
          <p key={x.id}>
            <a href={x.path}>
              {["Знакомство", "Просмотр"].includes(x.kind)
                ? new Date(x.slot).toLocaleString("ru")
                : x.slot.slice(0, 10)}{" "}
              · {x.kind} · {x.title} →
            </a>
          </p>
        ))}
      {q.data?.length === 0 && <p>Пока нет событий</p>}
    </details>
  );
}
function Create({ g, me, kind, defaults = {}, done }: Data) {
  const send = useAction(),
    [method, choose] = useState<string>("Поровну"),
    nonce = useRef(""),
    [busy, set] = useState(false);
  const poll = kind === "Голосования",
    expense = kind === "Расходы",
    budget = [
      "Расходы",
      "Покупки",
      "Переезд",
      "Инвентарь",
      "Проблемы",
    ].includes(kind);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          f = new FormData(form);
        const amount = String(f.get("amount") || "0").replace(",", ".");
        if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount))
          return flash("Сумма в рублях с точностью до копейки");
        nonce.current ||= crypto.randomUUID();
        set(true);
        if (
          await send("workspace", {
            kind,
            nonce: nonce.current,
            epoch: g.epoch,
            title: f.get("title"),
            body: f.get("body"),
            priority: f.get("priority"),
            category: f.get("category") || undefined,
            due: f.get("due") || undefined,
            owner: f.get("owner") || undefined,
            amount: Math.round(Number(amount) * 100),
            options: poll
              ? String(f.get("options"))
                  .split("\n")
                  .map((v) => v.trim())
                  .filter(Boolean)
              : [],
            secret: f.has("secret"),
            ...(expense
              ? {
                  method,
                  category: f.get("category"),
                  values:
                    method === "Поровну"
                      ? []
                      : f
                          .getAll("part")
                          .map((id) =>
                            Math.round(Number(f.get("part" + id)) * 100),
                          ),
                }
              : {}),
            participants: expense ? f.getAll("part") : undefined,
          })
        ) {
          nonce.current = "";
          form.reset();
          choose("Поровну");
          done?.();
        }
        set(false);
      }}
    >
      <label>
        {poll ? "Вопрос" : "Название"}
        <input
          name="title"
          list={"ideas" + kind}
          defaultValue={defaults.title}
          maxLength={100}
          required
        />
      </label>
      <datalist id={"ideas" + kind}>
        {ideas[kind]?.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </datalist>
      <label>
        {kind === "Покупки" ? "Количество и комментарий" : "Описание"}
        <textarea name="body" maxLength={1200} defaultValue={defaults.body} />
      </label>
      <div className="fields">
        <label>
          {expense
            ? "Кто оплатил"
            : kind === "Инвентарь"
              ? "Владелец со слов группы"
              : "Ответственный"}
          <select
            name="owner"
            defaultValue={expense ? me.id : ""}
            required={expense}
          >
            <option value="">Вся группа</option>
            {g.members.map((m: Data) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {expense
            ? "Дата расхода"
            : kind === "Инвентарь"
              ? "Приобретено"
              : "Срок включительно, UTC"}
          <input
            name="due"
            required={expense}
            type="date"
            defaultValue={expense ? new Date().toISOString().slice(0, 10) : ""}
          />
        </label>
        <label>
          Приоритет
          <select name="priority">
            <option>Обычный</option>
            <option>Срочно</option>
            <option>Позже</option>
          </select>
        </label>
        {["Инвентарь", "Проблемы"].includes(kind) && (
          <label>
            Категория
            <select name="category">
              {categories.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        {kind === "Инвентарь" && (
          <small>
            Организационный учёт. Запись не подтверждает право собственности.
          </small>
        )}
        {budget && (
          <label>
            {expense ? "Сумма" : "Оценка"}, ₽
            <input
              name="amount"
              inputMode="decimal"
              defaultValue={defaults.amount ? defaults.amount / 100 : ""}
              required={expense}
            />
          </label>
        )}
      </div>
      {expense && (
        <fieldset>
          <legend>Участники и доли</legend>
          <label>
            Категория
            <select name="category">
              {categories.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Распределение
            <select value={method} onChange={(e) => choose(e.target.value)}>
              {modes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {g.members.map((m: Data) => (
            <label key={m.id}>
              <input type="checkbox" name="part" value={m.id} defaultChecked />
              {m.name}
              {method !== "Поровну" && (
                <input
                  name={"part" + m.id}
                  type="number"
                  step=".01"
                  min="0"
                  placeholder={
                    method === "Суммы" ? "₽" : method === "Веса" ? "Вес" : "%"
                  }
                />
              )}
            </label>
          ))}
        </fieldset>
      )}
      {poll && (
        <>
          <label>
            От 2 до 8 вариантов, каждый на новой строке
            <textarea name="options" required />
          </label>
          <label>
            <input type="checkbox" name="secret" /> Скрыть голоса до завершения
          </label>
        </>
      )}
      <button disabled={busy}>Добавить · {kind}</button>
    </form>
  );
}
function Section({ g, kind, me }: Data) {
  const expense = kind === "Расходы",
    rule = kind === "Правила",
    poll = kind === "Голосования";
  const name = (id: string) =>
    g.members.find((m: Data) => m.id === id)?.name || "Все";
  const modules = useData<Data[]>("modules");
  const b = useBalance(expense);
  return (
    <>
      <details>
        <summary>Новая запись</summary>
        <Create g={g} kind={kind} me={me} />
      </details>
      {expense && (
        <>
          <p>
            Ручной учёт без переводов. Спорные и отменённые записи исключены.
            Исправление через отмену и новую запись.
          </p>
          {b.error?.message}
          {b.data?.summary.map((m) => (
            <p key={m.uid}>
              <strong>{name(m.uid)}</strong> · оплачено {money(m.paid)} · доля{" "}
              {money(m.share)} · баланс {money(m.net)}
            </p>
          ))}
          {b.data?.transfers.map((t) => (
            <p key={t.from + t.to}>
              К возмещению · {name(t.from)} → {name(t.to)} · {money(t.amount)}
            </p>
          ))}
        </>
      )}
      {poll && (
        <p>
          Опрос не заменяет обязательное согласие участников. До закрытия можно
          изменить выбор.
        </p>
      )}
      <List
        path={"workspace?kind=" + encodeURIComponent(kind)}
        render={(r) => {
          const options = rule ? ["Согласен", "Пересмотреть"] : r.options;
          const current = r.votes.find((v: Data) => v.uid === me.id);
          const active = !["Куплено", "Отменено", "Завершено"].includes(
            r.state,
          );
          const base = { id: r.id, version: r.version };
          const canCancel =
            me.id === r.author || (!expense && g.leader === me.id);
          const action = (a: string, label = a) => (
            <Act key={a} path="workspace/action" data={{ ...base, action: a }}>
              {label}
            </Act>
          );
          return (
            <>
              <small>
                {r.priority} · {r.state} · {r.due || "Без срока"}
              </small>
              <h3>{r.title}</h3>
              {["Инвентарь", "Проблемы"].includes(kind) && (
                <small>{r.category}</small>
              )}
              <p>{r.body}</p>
              <p>
                Автор · {name(r.author)} ·{" "}
                {expense
                  ? "Оплатил"
                  : kind === "Инвентарь"
                    ? "Владелец"
                    : "Ответственный"}{" "}
                · {name(r.owner)}
              </p>
              {!!r.amount && (
                <p>
                  {money(r.amount)}{" "}
                  {expense && " · " + r.participants.map(name).join(", ")}
                </p>
              )}
              {options.map((option: string) => (
                <div key={option}>
                  {active ? (
                    <Act
                      path="workspace/action"
                      data={{ ...base, action: "Голос", value: option }}
                    >
                      {current?.choice === option ? "✓ " : ""}
                      {option}
                    </Act>
                  ) : (
                    option
                  )}
                  {(!r.secret || r.state === "Завершено") &&
                    " · " +
                      r.votes
                        .filter((v: Data) => v.choice === option)
                        .map((v: Data) => name(v.uid))
                        .join(", ")}
                </div>
              ))}
              {active && (
                <div className="row">
                  {poll && canCancel && action("Завершено", "Закрыть опрос")}
                  {expense &&
                    r.state === "Открыто" &&
                    action("Спорный", "Оспорить")}
                  {!expense &&
                    !rule &&
                    !poll &&
                    (kind === "Инвентарь"
                      ? ["Исправно", "Ремонт", "Архив"]
                      : ["В работе", "Готово", "Открыто"]
                    )
                      .filter((x) => x !== r.state)
                      .map((a) => action(a))}
                  {kind === "Покупки" &&
                    r.amount > 0 &&
                    modules.data?.some(
                      (m) => m.name === "Расходы" && m.enabled,
                    ) && (
                      <Act
                        path="workspace/action"
                        data={{ ...base, action: "Куплено" }}
                        confirmText={
                          "Записать " +
                          money(r.amount) +
                          " на вас и разделить поровну между всеми?"
                        }
                      >
                        Куплено · записать расход
                      </Act>
                    )}
                  {canCancel && action("Отменено", "Отменить запись")}
                </div>
              )}
              <details>
                <summary>История и комментарии</summary>
                {r.logs.map((x: Data, i: number) => (
                  <p key={i}>
                    {new Date(x.created).toLocaleString("ru")} · {name(x.actor)}{" "}
                    · {x.body}
                  </p>
                ))}
                <Form
                  fields={[["value", "Комментарий", "textarea"]]}
                  path="workspace/action"
                  extra={{ ...base, action: "Комментарий" }}
                  title="Добавить комментарий"
                />
              </details>
            </>
          );
        }}
      />
    </>
  );
}
export function Workspace({ g, me }: Data) {
  const q = useData<Data[]>("modules", true),
    [kind, set] = useState("");
  const stats = useData<Data[]>("plan/summary", true);
  const choices = q.data?.filter((m) => m.enabled && ideas[m.name]) || [];
  return (
    <section>
      <h2>План группы</h2>
      {stats.data?.map((x) => (
        <p key={x.kind}>
          {x.kind} · завершено {x.finished} из {x.total}{" "}
          {x.planned > 0 && " · осталось по плану " + money(x.planned)}
        </p>
      ))}
      <p>
        После смены состава начинается новый план. Предыдущие периоды доступны в
        истории составов.
      </p>
      <Agenda />
      <div className="row">
        {choices.map((m) => (
          <button
            key={m.name}
            className={kind === m.name ? "" : "alt"}
            onClick={() => set(kind === m.name ? "" : m.name)}
          >
            {m.name}
          </button>
        ))}
      </div>
      {q.error?.message}
      {choices.some((m) => m.name === kind) && (
        <Section key={kind + g.epoch} g={g} kind={kind} me={me} />
      )}
    </section>
  );
}
