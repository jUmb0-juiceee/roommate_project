import { useState } from "react";
import { useData, Data, Act, useAction } from "./ui";
import { categories } from "../../../packages/contracts/ledger";
function Entries({ t, plan, me, pay }: Data) {
  const [page, set] = useState(0),
    send = useAction();
  const q = useData<Data[]>(
    "occurrences?id=" + plan.id + "&page=" + page,
    true,
  );
  const members = t.members.filter((m: Data) => plan.people.includes(m.id));
  return (
    <>
      {q.error?.message}
      {q.data?.map((x) => {
        const base = { id: x.id, version: x.version },
          pending = !t.ended && x.state === "Запланировано";
        return (
          <article key={x.id}>
            <strong>
              {x.due} · {members.find((m: Data) => m.id === x.owner)?.name}
            </strong>{" "}
            · {x.state}{" "}
            {pay && (x.amount ? " · " + x.amount / 100 + " ₽" : " · По факту")}
            {pending && x.owner === me.id && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send("occurrence", {
                    ...base,
                    action: "Выполнено",
                    amount: pay
                      ? Math.round(
                          Number(new FormData(e.currentTarget).get("sum")) *
                            100,
                        )
                      : undefined,
                  });
                }}
              >
                {pay && (
                  <label>
                    Фактическая сумма, ₽
                    <input
                      type="number"
                      step=".01"
                      min=".01"
                      required
                      name="sum"
                      defaultValue={x.amount / 100 || ""}
                    />
                  </label>
                )}
                <button>
                  {pay ? "Записать оплату в расходы" : "Выполнено"}
                </button>
              </form>
            )}
            {pending && [x.owner, plan.author].includes(me.id) && (
              <>
                <details>
                  <summary>
                    Изменить срок {pay ? "" : "или исполнителя"}
                  </summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      send("occurrence", {
                        ...base,
                        action: "Изменить",
                        due: f.get("due"),
                        owner: pay ? x.owner : f.get("owner"),
                      });
                    }}
                  >
                    <input
                      aria-label="Новый срок"
                      type="date"
                      name="due"
                      required
                      defaultValue={x.due}
                    />
                    {!pay && (
                      <select
                        aria-label="Исполнитель"
                        name="owner"
                        defaultValue={x.owner}
                      >
                        {members.map((m: Data) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <button>Изменить</button>
                  </form>
                </details>
                <Act
                  path="occurrence"
                  data={{ ...base, action: "Пропущено" }}
                  confirmText="Пропустить этот срок?"
                >
                  Пропустить
                </Act>
              </>
            )}
          </article>
        );
      })}
      {!!page && <button onClick={() => set(page - 1)}>Новее</button>}
      {q.data?.length === 20 && (
        <button onClick={() => set(page + 1)}>Раньше</button>
      )}
    </>
  );
}
export function Routines({ kind, me, t }: Data) {
  const [page, set] = useState(0),
    [chosen, pick] = useState(""),
    [open, show] = useState(false),
    send = useAction(),
    pay = kind === "Расходы";
  const q = useData<Data[]>(
    open
      ? "routines?period=" +
          t.id +
          "&kind=" +
          encodeURIComponent(kind) +
          "&page=" +
          page
      : "",
    true,
  );
  const plan = q.data?.find((x) => x.id === chosen);
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>{pay ? "Регулярные платежи" : "Ротация обязанностей"}</summary>
      <p>
        Первый срок создаётся сразу, следующие за неделю. Пауза останавливает
        создание новых записей. Смена состава закрывает расписание.{" "}
        {pay
          ? "Платит первый выбранный по списку, сумма делится поровну после подтверждения плательщика."
          : "Исполнители чередуются в порядке списка."}
      </p>
      {!t.ended && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            if (
              await send("routines", {
                period: t.id,
                nonce: crypto.randomUUID(),
                title: f.get("title"),
                frequency: f.get("frequency"),
                kind,
                begins: f.get("begins"),
                until: f.get("until") || undefined,
                category: f.get("category") || "Прочее",
                people: f.getAll("people"),
                amount: Math.round(Number(f.get("amount")) * 100),
              })
            )
              form.reset();
          }}
        >
          <label>
            Название
            <input name="title" required maxLength={100} />
          </label>
          {pay && (
            <>
              <label>
                Категория
                <select name="category">
                  {categories.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                План, ₽ · пустое поле для переменной суммы
                <input type="number" step=".01" min="0" name="amount" />
              </label>
            </>
          )}
          <label>
            Повтор
            <select name="frequency">
              <option>Неделя</option>
              <option>Месяц</option>
              <option>Год</option>
            </select>
          </label>
          <label>
            Начало
            <input
              type="date"
              name="begins"
              required
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
          </label>
          <label>
            Конец, если нужен
            <input type="date" name="until" />
          </label>
          {t.members.map((m: Data) => (
            <label key={m.id}>
              <input
                type="checkbox"
                name="people"
                value={m.id}
                defaultChecked
              />
              {m.name}
            </label>
          ))}
          <button>Создать расписание</button>
        </form>
      )}
      {q.error?.message}
      {q.data?.map((x) => (
        <button key={x.id} onClick={() => pick(x.id)}>
          {x.title} · {x.frequency} ·{" "}
          {x.paused
            ? "Пауза"
            : x.until_date && x.until_date < x.next_due
              ? "Последний срок создан"
              : "Следующий срок " + x.next_due}
        </button>
      ))}
      {!!page && <button onClick={() => set(page - 1)}>Назад</button>}
      {q.data?.length === 20 && (
        <button onClick={() => set(page + 1)}>Далее</button>
      )}
      {plan && (
        <>
          <h3>{plan.title}</h3>
          {!t.ended && plan.author === me.id && (
            <Act
              path="routines/pause"
              data={{ id: plan.id, paused: !plan.paused }}
            >
              {plan.paused ? "Возобновить" : "Приостановить"}
            </Act>
          )}
          <Entries key={plan.id} t={t} plan={plan} me={me} pay={pay} />
        </>
      )}
    </details>
  );
}
