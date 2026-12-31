import { Form, Data, Act, List } from "./ui";
import { Block } from "./contact";
export function Apply({ l, group }: Data) {
  return (
    <details>
      <summary>Подать заявку</summary>
      <Form
        path="applications"
        extra={{ id: l.id, revision: l.revision, group }}
        title={group ? "На согласование группы" : "Отправить заявку"}
        next="/applications"
        fields={[
          ["date", "Желаемый въезд", "date"],
          ["intro", "Кто будет жить", "text"],
          ["body", "Сообщение", "textarea"],
          ["slots", "Удобное время просмотра", "text"],
        ]}
      />
    </details>
  );
}

import { useAction, flash } from "./ui";
export function Journey({ params, me }: Data) {
  const send = useAction();
  return (
    <>
      <h1>Заявки и просмотры</h1>
      <nav>
        <a href="/applications">Все</a>
        <a href="/applications?scope=in">Входящие</a>
        <a href="/applications?scope=out">Исходящие</a>
        <a href="/saved">Внешние ссылки</a>
      </nav>
      <List
        path={"applications?" + params}
        poll
        render={(r) => (
          <>
            <small>
              {r.owner === me.id ? "Входящая" : "Исходящая"} · {r.count} чел.
            </small>
            <h2>
              <a href={"/applications?id=" + r.id}>{r.title}</a>
            </h2>
            <strong>{r.state}</strong>
            <details>
              <summary>Мои заметки по заявке</summary>
              <Form
                path="applications/note"
                value={r}
                extra={{ id: r.id }}
                title="Сохранить заметку"
                fields={[
                  [
                    "private_note",
                    r.owner === me.id
                      ? "Условия и впечатления о заявителях"
                      : "Вопросы, плюсы, минусы и дополнительные расходы",
                    "textarea",
                    true,
                  ],
                ]}
              />
            </details>
            {!r.live && !r.done && (
              <p>Объект недоступен. Проверьте доступные действия ниже.</p>
            )}
            <p>
              {r.details.intro} · заезд {r.details.date}
              <br />
              Расчёт {r.details.unknown ? "от " : ""}
              {r.details.monthly / 100} ₽/мес.
            </p>
            {r.details.split && (
              <p>
                {r.details.split.agreed ? "Согласованные доли" : "Поровну"} · в
                месяц{" "}
                {r.details.split.shares.map((n: number) => n / 100).join(" / ")}{" "}
                ₽ · разово {r.details.split.unknown ? "от " : ""}
                {r.details.split.extra
                  .map((n: number) => n / 100)
                  .join(" / ")}{" "}
                ₽
              </p>
            )}
            <p>{r.details.body}</p>
            <small>Удобное время · {r.details.slots}</small>
            {r.proposals?.length > 1 && (
              <p>
                Варианты ·{" "}
                {r.proposals
                  .map((v: string) => new Date(v).toLocaleString("ru"))
                  .join(" / ")}
                . При общем согласии выбирается ближайший свободный вариант.
                Если время занято, измените выбор. На просмотр отведён час.
              </p>
            )}
            {r.slot && r.proposals?.length <= 1 && (
              <strong>
                {new Date(r.slot).toLocaleString("ru")} · местное время
              </strong>
            )}
            {r.state === "Просмотр подтверждён" && (
              <>
                <a
                  className="btn alt"
                  download
                  href={"/api/v1/calendar?id=" + r.id}
                >
                  В календарь .ics
                </a>
                <details>
                  <summary>Чек-лист просмотра</summary>
                  {[
                    "Уточнить полномочия автора",
                    "Сверить расходы и возврат залога",
                    "Осмотреть комнаты и технику",
                    "Обсудить соседей, гостей и тишину",
                    "Проверить окна и двери",
                    "Водоснабжение",
                    "Электричество",
                    "Отопление",
                    "Сантехника",
                    "Интернет",
                    "Мебель",
                    "Места хранения",
                    "Уточнить коммунальные платежи",
                    "Сверить описание объекта",
                    "Уточнить согласие на совместную аренду",
                  ].map((x, i) => (
                    <label key={x}>
                      <input
                        type="checkbox"
                        checked={r.checks.includes(i)}
                        onChange={(e) =>
                          send("applications/check", {
                            id: r.id,
                            slot: r.slot,
                            item: i,
                            checked: e.target.checked,
                          })
                        }
                      />{" "}
                      {x}
                    </label>
                  ))}
                  <small>
                    Личные отметки сохраняются до переноса просмотра.
                  </small>
                </details>
              </>
            )}
            {r.negatives > 0 && (
              <p>Сообщили об отсутствии сделки · {r.negatives}</p>
            )}
            {r.state === "Просмотр подтверждён" &&
              Date.parse(r.slot) > Date.now() && (
                <small>
                  Отметить факт просмотра можно с назначенного времени.
                </small>
              )}
            {r.approved > 0 && <p>Подтверждений · {r.approved}</p>}
            {r.cid && <a href={"/messages?id=" + r.cid}>Чат заявки →</a>}
            {r.actions.map((action: string) => {
              const data = { id: r.id, version: r.version, action };
              if (action === "Подтвердить" && r.proposals?.length > 1)
                return (
                  <form
                    key={r.version}
                    onSubmit={(e) => {
                      e.preventDefault();
                      send("applications/action", {
                        ...data,
                        choices: new FormData(e.currentTarget).getAll("choice"),
                      });
                    }}
                  >
                    <fieldset>
                      <legend>
                        Удобное время · оставьте пустым, если ничего не подходит
                      </legend>
                      {r.proposals
                        .filter((v: string) => Date.parse(v) > Date.now())
                        .map((v: string) => (
                          <label key={v}>
                            <input
                              type="checkbox"
                              name="choice"
                              value={v}
                              defaultChecked={r.mine?.includes(v)}
                            />
                            {new Date(v).toLocaleString("ru")}
                          </label>
                        ))}
                    </fieldset>
                    <button>Подтвердить выбор</button>
                  </form>
                );
              if (action === "Предложить время")
                return (
                  <form
                    key={action}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const slot = new Date(
                        String(new FormData(e.currentTarget).get("slot")),
                      );
                      if (!(slot.getTime() > Date.now()))
                        return flash("Выберите будущее время");
                      send("applications/action", {
                        ...data,
                        slot: slot.toISOString(),
                        choices: new FormData(e.currentTarget)
                          .getAll("alternative")
                          .filter(Boolean)
                          .map((x) => new Date(String(x)).toISOString()),
                      });
                    }}
                  >
                    <label>
                      Просмотр ·{" "}
                      {Intl.DateTimeFormat().resolvedOptions().timeZone}
                      <input name="slot" type="datetime-local" required />
                    </label>
                    <details>
                      <summary>Предложить дополнительные варианты</summary>
                      {[2, 3, 4, 5].map((i) => (
                        <label key={i}>
                          Вариант {i}
                          <input name="alternative" type="datetime-local" />
                        </label>
                      ))}
                    </details>
                    <button>{action}</button>
                  </form>
                );
              if (action === "Отменить")
                return (
                  <Form
                    key={action}
                    path="applications/action"
                    fields={[["reason", "Причина", "text"]]}
                    title={action}
                    extra={data}
                  />
                );
              return (
                <Act
                  key={action}
                  path="applications/action"
                  data={data}
                  danger={["Отозвать", "Отклонить", "Без сделки"].includes(
                    action,
                  )}
                >
                  {action}
                </Act>
              );
            })}
            <details>
              <summary>История</summary>
              {r.events.map((e: Data) => (
                <p key={e.id}>
                  <time>{new Date(e.created).toLocaleString("ru")}</time>{" "}
                  {e.body}
                </p>
              ))}
              <Block id={r.owner === me.id ? r.uid : r.owner} />
            </details>
          </>
        )}
      />
    </>
  );
}
