import { useState } from "react";
import { Act, Data, useAction, useData } from "./ui";
const topics = [
  "Как проходит твой обычный день?",
  "Как часто стоит убирать общие комнаты?",
  "Когда удобно принимать гостей?",
  "Какие продукты покупаем вместе?",
  "С какого часа соблюдаем тишину?",
  "Как договариваемся о покупках?",
  "Как делим расходы?",
  "Что важно для личных границ?",
  "Как долго планируешь жить вместе?",
  "Что понравилось в прошлом опыте аренды?",
  "Как лучше решать конфликты?",
  "Что ждёшь от совместной жизни?",
];
const prompts = [
  "Покупаем продукты вместе?",
  "Убираем по графику?",
  "Согласуем гостей заранее?",
  "Соблюдаем тишину после 22 часов?",
];
export function Intro({ id, me }: Data) {
  const mods = useData<Data[]>("modules", true);
  const [open, toggle] = useState(false),
    [question, set] = useState(topics[0]);
  const on = mods.data?.some((m) => m.name === "Знакомство" && m.enabled);
  const q = useData(open && on ? "intro?id=" + id : "", true);
  const send = useAction(),
    m = q.data?.meeting,
    version = m?.version ?? 0;
  if (!on) return null;
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Знакомство · вопросы и встреча</summary>
      {q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : (
        q.data && (
          <>
            <select
              aria-label="Вопрос для знакомства"
              value={question}
              onChange={(e) => set(e.target.value)}
            >
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <Act path="messages/send" data={{ id, body: question }}>
              Отправить вопрос в чат
            </Act>
            <h3>Опрос для двоих</h3>
            <p>Ответы видны друг другу, только пока оба согласны.</p>
            {q.data.mine ? (
              <>
                {prompts.map((p, i) => (
                  <p key={p}>
                    {p} · {q.data!.mine[i]}{" "}
                    {q.data!.peer
                      ? " / " +
                        q.data!.peer[i] +
                        (q.data!.peer[i] === q.data!.mine[i] &&
                        q.data!.mine[i] !== "Обсудим"
                          ? " · совпало"
                          : " · обсудите")
                      : ""}
                  </p>
                ))}
                <Act path="intro" data={{ id, answers: null }}>
                  Отозвать ответы
                </Act>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send("intro", {
                    id,
                    answers: new FormData(e.currentTarget).getAll("answer"),
                  });
                }}
              >
                {prompts.map((t) => (
                  <label key={t}>
                    {t}
                    <select name="answer" required>
                      <option value="">Выберите</option>
                      <option>Да</option>
                      <option>Нет</option>
                      <option>Обсудим</option>
                    </select>
                  </label>
                ))}
                <button>Согласиться и ответить</button>
              </form>
            )}
            <h3>Встреча</h3>
            {m && (
              <>
                <p>
                  {m.kind} · {new Date(m.slot).toLocaleString("ru")} · {m.state}
                </p>
                {m.state === "Подтверждено" && (
                  <a href={"/api/v1/meeting/calendar?id=" + id}>
                    Экспорт .ics · напомним за час
                  </a>
                )}
                {new Date(m.slot) > new Date() &&
                  ["Предложено", "Подтверждено"].includes(m.state) && (
                    <div className="row">
                      {(m.proposer !== me.id && m.state === "Предложено"
                        ? ["Подтверждено", "Отклонено"]
                        : ["Отменено"]
                      ).map((state) => (
                        <Act
                          key={state}
                          path="meeting"
                          data={{ id, version, state }}
                        >
                          {
                            {
                              Подтверждено: "Подтвердить",
                              Отклонено: "Отклонить",
                              Отменено: "Отменить встречу",
                            }[state]
                          }
                        </Act>
                      ))}
                    </div>
                  )}
              </>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void send("meeting", {
                  id,
                  version,
                  state: "Предложено",
                  kind: f.get("kind"),
                  slot: new Date(String(f.get("slot"))).toISOString(),
                });
              }}
            >
              <select name="kind" aria-label="Формат встречи">
                <option>В чате</option>
                <option>Лично</option>
              </select>
              <label>
                Местные дата и время
                <input name="slot" type="datetime-local" required />
              </label>
              <button>
                {m ? "Предложить новое время" : "Предложить встречу"}
              </button>
            </form>
          </>
        )
      )}
    </details>
  );
}
