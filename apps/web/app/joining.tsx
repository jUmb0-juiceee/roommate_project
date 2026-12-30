import { useEffect, useState } from "react";
import { Act, Data, Form, List, api, flash, useAction, useData } from "./ui";
export function Incoming({ me, path }: Data) {
  const [token, set] = useState(""),
    send = useAction();
  useEffect(() => {
    const hash = location.hash.match(/^#join=([a-f0-9]{64})$/);
    if (hash) {
      sessionStorage.setItem("invite", hash[1]);
      history.replaceState(null, "", location.pathname + location.search);
    }
    set(sessionStorage.getItem("invite") || "");
  }, []);
  const clear = () => {
    sessionStorage.removeItem("invite");
    set("");
  };
  if (!token) return null;
  return (
    <article>
      <h2>Приглашение по ссылке</h2>
      {!me ? (
        <p>Войдите или зарегистрируйтесь в этой вкладке.</p>
      ) : me.state !== "Активна" ? (
        <a href="/profile">Сначала активируйте анкету</a>
      ) : path !== "group" ? (
        <a href="/group">Продолжить вступление</a>
      ) : (
        <>
          <p>
            Участники увидят имя и совместимость. После их согласия подтвердите
            вступление здесь.
          </p>
          <button
            onClick={async () => {
              if (await send("join/claim", { token })) {
                clear();
                flash("Запрос отправлен. Дождитесь согласия группы.");
              }
            }}
          >
            Запросить вступление
          </button>
        </>
      )}
      <button className="alt" onClick={clear}>
        Забыть ссылку
      </button>
    </article>
  );
}
export function LinkInvite({ g }: Data) {
  const q = useData("join/link", true),
    [value, set] = useState(""),
    [busy, wait] = useState(false);
  const ready =
    g.members.length === 1 ||
    (g.members.length === 2 && g.recruiting.length === 2);
  return (
    <details>
      <summary>Одноразовое приглашение</summary>
      <p>
        Ссылка действует 24 часа на один запрос. Поделитесь ею лично. Каждый
        участник должен отдельно одобрить кандидата.
      </p>
      {q.data?.id ? (
        <>
          <p>
            До {new Date(q.data.expires).toLocaleString("ru")} ·{" "}
            {q.data.claimed ? "Запрос получен" : "Ожидает использования"}
          </p>
          {value && !q.data.claimed && (
            <label>
              Ссылка для знакомого
              <input
                value={value}
                readOnly
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
          <Act path="join/revoke" data={{ id: q.data.id }}>
            Отозвать ссылку и запрос
          </Act>
        </>
      ) : ready ? (
        <button
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              const r = await api("join/link", { epoch: g.epoch });
              set(location.origin + "/group#join=" + r.token);
              await q.refetch();
            } catch (e) {
              flash(String(e));
            } finally {
              wait(false);
            }
          }}
        >
          Создать ссылку
        </button>
      ) : (
        <p>Нужно свободное место и согласие пары на поиск третьего.</p>
      )}
      {q.error?.message}
    </details>
  );
}
export function Replacement({ g, me }: Data) {
  const q = useData("vacancies/team", true),
    v = q.data;
  const leaving = g.members.find((m: Data) => m.id === me.id)?.leaves_on;
  return (
    <details>
      <summary>Поиск замены</summary>
      <p>
        Публикация показывает только город, тип места, бюджет и дату. Разрешение
        собственника проверяйте самостоятельно. После выезда кандидат
        подтверждает вступление.
      </p>
      {q.error?.message}
      {v?.id ? (
        <>
          <h3>
            {v.kind} · {v.budget} ₽ с {v.available}
          </h3>
          <p>
            {v.ended
              ? "Место освободилось"
              : v.published
                ? "Поиск открыт"
                : "Ожидаем согласия группы"}
          </p>
          {!v.ended && !v.approvals.includes(me.id) && (
            <Act
              path="vacancies/action"
              data={{ id: v.id, action: "Согласен" }}
            >
              Согласовать поиск
            </Act>
          )}
          {v.candidates.map((c: Data) => (
            <article key={c.id}>
              <strong>{c.name}</strong> · {c.budget} ₽
              {v.ended && g.leader === me.id && (
                <Act
                  path="vacancies/action"
                  data={{ id: v.id, candidate: c.id, action: "Пригласить" }}
                >
                  Пригласить
                </Act>
              )}
            </article>
          ))}
          <Act
            path="vacancies/action"
            data={{ id: v.id, action: "Закрыть" }}
            confirmText="Удалить предложение и отклики?"
          >
            Закрыть поиск
          </Act>
        </>
      ) : leaving && g.members.length > 1 ? (
        <Form
          title="Предложить поиск замены"
          path="vacancies"
          fields={[
            ["kind", "Освобождается", ["Комната", "Место"]],
            ["budget", "Бюджет, ₽", "number"],
          ]}
        />
      ) : (
        <p>Сначала укажите свой план выезда в группе от двух человек.</p>
      )}
    </details>
  );
}
export function Vacancies() {
  return (
    <details>
      <summary>Освобождающиеся места в моём городе</summary>
      <p>
        При отклике группа увидит ваше имя и бюджет. Подтвердите вступление
        отдельно после приглашения.
      </p>
      <List
        path="vacancies"
        render={(v) => (
          <>
            <h3>
              {v.kind} · {v.city}
            </h3>
            <p>
              С {v.available} · {v.budget} ₽
            </p>
            <Act
              path="vacancies/action"
              data={{
                id: v.id,
                action: v.applied ? "Отозвать" : "Откликнуться",
              }}
            >
              {v.applied ? "Отозвать отклик" : "Откликнуться"}
            </Act>
          </>
        )}
      />
    </details>
  );
}
