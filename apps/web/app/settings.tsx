import { useState } from "react";
import { distribute } from "../../../packages/contracts/split";
import { Act, List, Form, Data, useAction, useData } from "./ui";
export function Settings() {
  const q = useData("preferences"),
    send = useAction();
  return (
    <>
      <article>
        <h2>Уведомления</h2>
        {q.data && (
          <form
            key={q.data.muted.join(",")}
            onSubmit={(e) => {
              e.preventDefault();
              send("preferences", {
                muted: new FormData(e.currentTarget).getAll("muted"),
              });
            }}
          >
            Отключить уведомления
            {["Сообщения", "Поиски", "Интересы", "Группа", "Заявки"].map(
              (m) => (
                <label key={m}>
                  <input
                    type="checkbox"
                    name="muted"
                    defaultChecked={q.data?.muted.includes(m)}
                    value={m}
                  />{" "}
                  {m}
                </label>
              ),
            )}
            <button>Сохранить настройки</button>
          </form>
        )}
      </article>
      <details>
        <summary>Мои действия</summary>
        <List
          path="activity"
          render={(x) => (
            <>
              {x.action} · {new Date(x.created).toLocaleString("ru")}
            </>
          )}
        />
      </details>
      <details>
        <summary>Пароль и сеансы</summary>
        <div className="stack">
          <Form
            path="auth/password"
            title="Изменить пароль и выйти на других устройствах"
            fields={[
              ["current", "Текущий пароль", "password"],
              ["password", "Новый пароль от 12 символов", "password"],
            ]}
          />
          <List
            path="sessions"
            render={(s) => (
              <>
                Вход · {new Date(s.created).toLocaleString("ru")}
                {s.current_session ? (
                  " · этот сеанс"
                ) : (
                  <Act path="sessions/revoke" data={{ id: s.id }}>
                    Завершить сеанс
                  </Act>
                )}
              </>
            )}
          />
        </div>
      </details>
      <details>
        <summary>Мои жалобы</summary>
        <List
          path="reports"
          render={(x) => (
            <p>
              {x.kind} · {x.state} · {x.reason}
            </p>
          )}
        />
      </details>
      <details>
        <summary>Обратная связь</summary>
        <div className="stack">
          <Form
            path="feedback"
            fields={[
              [
                "category",
                "Тема",
                [
                  "Ошибка",
                  "Предложение",
                  "Интерфейс",
                  "Поиск",
                  "Заявка",
                  "Отзыв",
                  "Другое",
                ],
                true,
              ],
              ["body", "Сообщение местной поддержке", "textarea"],
            ]}
            title="Отправить обращение"
          />
          <List
            path="feedback"
            render={(f) => (
              <>
                <p>{f.body}</p>
                <strong>
                  {f.category} ·{" "}
                  {f.closed
                    ? "Закрыто"
                    : f.response
                      ? "Получен ответ"
                      : "Ожидает ответа"}
                </strong>
                {f.replies?.map((r: Data, i: number) => (
                  <p key={i}>
                    {r.staff ? "Поддержка" : "Вы"} · {r.body}
                  </p>
                ))}
                {!f.closed && (
                  <>
                    <Form
                      path="feedback/add"
                      extra={{ id: f.id }}
                      fields={[["body", "Уточнение", "textarea"]]}
                      title="Дополнить обращение"
                    />
                    <Act path="feedback/close" data={{ id: f.id }}>
                      Закрыть обращение
                    </Act>
                  </>
                )}
              </>
            )}
          />
        </div>
      </details>
    </>
  );
}
export function Agreement({ me, g }: Data) {
  const { data: a } = useData("agreement", true);
  if (!a) return null;
  return (
    <details>
      <summary>
        Совместный быт · одобрили {a.approvals.length} из {g.members.length}
      </summary>
      <div className="stack">
        <small>
          Черновик для обсуждения. Не договор и не электронная подпись.
        </small>
        <div className="printable">
          <h3>Договорённости · версия {a.version}</h3>
          <p>{a.body}</p>
          <small>Не договор аренды</small>
        </div>
        {a.body && <button onClick={() => window.print()}>Распечатать</button>}
        {a.version > 0 && !a.approvals.includes(me.id) && (
          <Act path="agreement/approve" data={{ version: a.version }}>
            Одобрить версию {a.version}
          </Act>
        )}
        <Form
          key={a.version}
          path="agreement"
          extra={{ version: a.version }}
          fields={[["body", "Уборка, гости, тишина, расходы", "textarea"]]}
          value={{
            body:
              a.body ||
              "Ответственные и график уборки — \nГости — \nТишина — \nОбщие помещения — \nПокупки — \nРасходы — ",
          }}
          title="Сохранить новую версию"
        />
      </div>
    </details>
  );
}
function Ratio({ a, id }: Data) {
  const send = useAction();
  const n = a.members.length;
  const items = [
    ["Аренда", a.rent],
    ["КУ и регулярные", a.total - a.rent],
    ["Залог", a.deposit],
    ["Остальные разовые", a.extraTotal - a.deposit],
  ] as [string, number][];
  const [rates, set] = useState<string[][]>(() =>
    items.map(() =>
      a.members.map((_: Data, i: number) =>
        String((Math.floor(10000 / n) + Number(i < 10000 % n)) / 100),
      ),
    ),
  );
  const split = items.map(([, sum], i) => {
    try {
      return sum
        ? distribute(
            sum,
            rates[i].map((x) => (x === "" ? NaN : Math.round(Number(x) * 100))),
          )
        : Array(n).fill(0);
    } catch {
      return null;
    }
  });
  const parts = (offset: number) =>
    Object.fromEntries(
      a.members.map((m: Data, i: number) => [
        m.id,
        (split[offset]?.[i] || 0) + (split[offset + 1]?.[i] || 0),
      ]),
    );
  const valid = split.every(Boolean);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid)
          void send("allocation", {
            id,
            revision: a.revision,
            version: a.proposal?.version || 0,
            shares: parts(0),
            extras: a.extraTotal == null ? undefined : parts(2),
          });
      }}
    >
      {items.map(
        ([label, sum], i) =>
          !!sum && (
            <fieldset key={label}>
              <legend>
                {label} · {sum / 100} ₽
              </legend>
              {a.members.map((m: Data, j: number) => (
                <label key={m.id}>
                  {m.name}, %
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    required
                    value={rates[i][j]}
                    onChange={(e) =>
                      set(
                        rates.map((row, k) =>
                          i !== k
                            ? row
                            : row.map((v, l) => (l === j ? e.target.value : v)),
                        ),
                      )
                    }
                  />
                </label>
              ))}
              {!split[i] && <p role="alert">Нужно ровно 100%</p>}
            </fieldset>
          ),
      )}
      {a.extraTotal == null && (
        <p>Разовые расходы неизвестны, согласуем только месяц.</p>
      )}
      {valid &&
        a.members.map((m: Data) => (
          <p key={m.id}>
            {m.name} · {parts(0)[m.id] / 100} ₽ в месяц{" "}
            {a.extraTotal != null && "и " + parts(2)[m.id] / 100 + " ₽ разово"}
          </p>
        ))}
      <small>
        Сохраняются итоговые суммы в копейках. Остаток получают участники с
        наибольшей дробной частью. Изменение согласованных долей остановит
        заявку до подтверждения просмотра.
      </small>
      <button disabled={!valid}>Предложить рассчитанные суммы</button>
    </form>
  );
}
export function Allocation({ id, me }: Data) {
  const [ratio, setRatio] = useState(false);
  const q = useData("allocation?id=" + id, true),
    send = useAction();
  const a = q.data;
  const formKey =
    a &&
    [
      a.revision,
      a.proposal?.version || 0,
      ...a.members.map((m: Data) => m.id),
    ].join("/");
  return (
    <details>
      <summary>Предложить свои доли</summary>
      <label>
        <input
          type="checkbox"
          checked={ratio}
          onChange={(e) => setRatio(e.target.checked)}
        />{" "}
        Делить расходы по процентам
      </label>
      {ratio && a ? (
        <Ratio key={formKey} a={a} id={id} />
      ) : a ? (
        <form
          key={formKey}
          onSubmit={(e) => {
            e.preventDefault();
            const shares = Object.fromEntries(
              Array.from(new FormData(e.currentTarget))
                .filter(([k]) => !k.startsWith("extra"))
                .map(([k, v]) => [k, Math.round(Number(v) * 100)]),
            );
            send("allocation", {
              id,
              version: a.proposal?.version || 0,
              revision: a.revision,
              shares,
              extras:
                a.extraTotal == null
                  ? undefined
                  : Object.fromEntries(
                      a.members.map((m: Data) => [
                        m.id,
                        Math.round(
                          Number(
                            new FormData(e.currentTarget).get("extra" + m.id),
                          ) * 100,
                        ),
                      ]),
                    ),
            });
          }}
        >
          <p>
            В месяц · {a.total / 100} ₽. Разовые расходы ·{" "}
            {a.extraTotal == null ? "уточнить" : a.extraTotal / 100 + " ₽"}. Это
            внутреннее предложение.
          </p>
          {a.members.map((m: Data) => (
            <label key={m.id}>
              {m.name} {m.over && "· выше бюджета"}
              <input
                name={m.id}
                type="number"
                step="0.01"
                min="0"
                defaultValue={m.share / 100}
                required
              />
              {a.extraTotal != null && (
                <>
                  Разово, ₽
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    name={"extra" + m.id}
                    defaultValue={m.extra / 100}
                  />
                </>
              )}
            </label>
          ))}
          <small>
            Изменение согласованных долей или отзыв согласия до подтверждения
            просмотра остановит заявку. Её нужно будет подать заново.
          </small>
          <button>Предложить доли</button>
        </form>
      ) : (
        q.error?.message || "Загрузка…"
      )}
      {a?.proposal && (
        <>
          <p>
            Согласовали · {a.proposal.approvals.length} из {a.members.length}
          </p>
          {a.proposal.approvals.includes(me.id) && (
            <Act
              path="allocation/revoke"
              data={{ id, version: a.proposal.version }}
            >
              Отозвать согласие
            </Act>
          )}
          {!a.proposal.approvals.includes(me.id) && (
            <Act
              path="allocation/approve"
              data={{ id, version: a.proposal.version }}
            >
              Подтвердить доли
            </Act>
          )}
        </>
      )}
    </details>
  );
}
export function Analytics({ params }: Data) {
  const stages = useData<Data[]>("admin/stages");
  const retention = useData("admin/retention").data;
  const dates = new URLSearchParams();
  for (const k of ["from", "to"])
    if (params.get(k)) dates.set(k, params.get(k));
  const { data, error } = useData<Data[]>("admin/analytics?" + dates);
  return (
    <details open={dates.size > 0}>
      <summary>Активность за период</summary>
      <details>
        <summary>Этапы с версии 0.3</summary>
        <p>
          Все регистрации после обновления, без демо. Уникальные пользователи и
          среднее время до первого действия. Этапы не обязательно идут по
          порядку.
        </p>
        {stages.error?.message}
        {stages.data?.map((x) => (
          <p key={x.stage}>
            {x.stage} · {x.users} чел. · {x.hours} ч.
          </p>
        ))}
      </details>
      <div className="stack">
        <small>
          {retention && (
            <>
              <strong>
                DAU {retention.daily} · WAU {retention.weekly} · MAU{" "}
                {retention.monthly}
              </strong>
              <br />
              Аккаунты с записанным действием за 1, 7 и 30 дней по сегодня. Демо
              исключено. Возврат на полный день после регистрации, все зрелые
              когорты.{" "}
              {retention.days.map((x: Data) => (
                <span key={x.d}>
                  D{x.d} · {x.returned}/{x.eligible}{" "}
                </span>
              ))}
              <br />
            </>
          )}
          Даты UTC включительно. Успешные действия с момента включения журнала.
          По каждому виду показаны события и число разных аккаунтов.
        </small>
        <form>
          <label>
            От
            <input
              type="date"
              name="from"
              required
              defaultValue={dates.get("from") || ""}
            />
          </label>
          <label>
            До
            <input
              type="date"
              name="to"
              required
              defaultValue={dates.get("to") || ""}
            />
          </label>
          <button>Показать</button>
        </form>
        {error?.message}
        {data?.map((x) => (
          <div key={x.action}>
            {x.action} · {x.events} / {x.users}
            <progress
              className="w-full"
              max={data[0].events}
              value={x.events}
            />
          </div>
        ))}
        {data?.length === 0 && "Нет событий"}
        <a download href={"/api/v1/admin/analytics?csv=1&" + dates}>
          Скачать агрегаты CSV
        </a>
      </div>
    </details>
  );
}
