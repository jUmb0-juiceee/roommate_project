import { useEffect, useState, useRef } from "react";
import { Act, List, Data, Form, Fields, api, flash, Field } from "./ui";
import { useAction, useData } from "./ui";
import { Agenda } from "./workspace";
import { Intro } from "./intro";
import { Settings } from "./settings";
import {
  goals,
  yes,
  extraFields,
  socialLevels,
} from "../../../packages/contracts";
export function Report({
  kind,
  target,
}: {
  kind: string;
  target: string | number;
}) {
  return (
    <details>
      <summary>Пожаловаться</summary>
      <Form
        path="reports"
        title="Отправить жалобу"
        extra={{ kind, target }}
        fields={[
          [
            "reason",
            "Причина",
            ["Спам", "Мошенничество", "Поведение", "Недостоверность", "Другое"],
          ],
          ["comment", "Комментарий", "textarea", true],
        ]}
      />
    </details>
  );
}
export function Block({ id }: { id: string }) {
  return (
    <Act
      danger
      path="block"
      data={{ id }}
      confirmText="Контакт прекратится. Если вы в одной группе, вы выйдете из неё. Продолжить?"
    >
      Заблокировать
    </Act>
  );
}
function Composer({ id, reply, reset }: Data) {
  const draft = useData("draft?id=" + id);
  const nonce = useRef("");
  const [preview, image] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const send = useAction();
  const [busy, set] = useState(false);
  if (!draft.data) return <p>{draft.error?.message || "Загрузка…"}</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          fd = new FormData(form),
          file = fd.get("file") as File;
        set(true);
        try {
          nonce.current ||= crypto.randomUUID();
          let attachment;
          if (file.size) {
            if (file.size > 5242880) throw Error("Максимальный размер 5 МБ");
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            attachment = (await api("media/upload", { data, purpose: "chat" }))
              .id;
          }
          if (
            await send("messages/send", {
              id,
              body: fd.get("body"),
              nonce: nonce.current,
              reply: reply?.id,
              attachment,
            })
          ) {
            form.reset();
            image("");
            nonce.current = "";
            reset();
          }
        } catch (e) {
          flash(String(e));
        } finally {
          set(false);
        }
      }}
    >
      <label>
        Сообщение
        <textarea
          onChange={() => (nonce.current = "")}
          defaultValue={draft.data.draft}
          name="body"
          maxLength={3000}
          required
        />
      </label>
      <label>
        Фото с подписью{" "}
        {preview && (
          <img src={preview} alt="Перед отправкой" className="cover" />
        )}
        <input
          type="file"
          name="file"
          onChange={(e) => {
            nonce.current = "";
            const file = e.target.files?.[0];
            image(file ? URL.createObjectURL(file) : "");
          }}
          accept="image/png,image/jpeg,image/webp"
        />
      </label>
      <button
        type="button"
        className="alt"
        onClick={(e) =>
          void send("draft", {
            id,
            body: new FormData(e.currentTarget.form!).get("body"),
          })
        }
      >
        Сохранить черновик
      </button>
      <button disabled={busy}>{busy ? "Отправляем…" : "Отправить"}</button>
    </form>
  );
}
function Thread({ id, me }: Data) {
  const [reply, respond] = useState<Data>(),
    [q, search] = useState("");
  const send = useAction();
  const box = useRef<HTMLDivElement>(null),
    anchor = useRef(0),
    last = useRef(0);
  const [rows, set] = useState<Data[]>([]),
    [c, chat] = useState<Data>(),
    [error, err] = useState(""),
    [more, older] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (anchor.current) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = 0;
    } else if (
      !last.current ||
      el.scrollHeight - el.scrollTop - el.clientHeight < 240 ||
      (rows.at(-1)?.uid === me.id && last.current !== rows.at(-1)?.id)
    )
      el.scrollTop = el.scrollHeight;
    last.current = rows.at(-1)?.id || 0;
  }, [rows, me.id]);
  const oldest = useRef(0),
    generation = useRef(0);
  function merge(items: Data[], floor: number) {
    set((prev) => {
      const all = new Map(
        prev.filter((x) => x.id > floor).map((x) => [x.id, x]),
      );
      for (const m of items)
        if (m.id > floor && (all.get(m.id)?.sync_rev ?? -1) <= m.sync_rev)
          all.set(m.id, m);
      return [...all.values()].sort((a, b) => a.id - b.id);
    });
  }
  useEffect(() => {
    let stop = false,
      pos = 0,
      revision: number | undefined,
      floor = -1,
      delay = 3000,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!document.hidden)
        try {
          const before = generation.current;
          const r = await api(
            "messages?id=" +
              id +
              (revision == null
                ? ""
                : "&since=" + revision + "&lowest=" + oldest.current),
          );
          if (stop) return;
          if (floor !== -1 && floor !== r.chat.floor_id) {
            revision = undefined;
            oldest.current = 0;
            set([]);
            pos = 0;
            floor = -1;
            timer = setTimeout(poll, 0);
            return;
          }
          floor = r.chat.floor_id;
          chat(r.chat);
          err("");
          if (revision == null) {
            older(r.rows.length === 40);
            oldest.current = r.rows.length === 40 ? r.rows[0].id : 0;
          }
          if (r.rows.length) {
            merge(r.rows, floor);
            const end = Math.max(...r.rows.map((m: Data) => m.id));
            if (end > pos) {
              await api("messages/read", { id, pos: end });
              pos = end;
            }
          }
          if (before === generation.current) revision = r.revision;
          delay = r.revision < r.chat.sync_rev ? 100 : 3000;
        } catch (e) {
          if (!stop) {
            err(String(e));
            delay = Math.min(delay * 2, 30000);
          }
        }
      if (!stop) timer = setTimeout(poll, delay);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);
  if (error || !c) return <p>{error || "Загрузка…"}</p>;
  const other = c.a === me.id ? c.b : c.a;
  return (
    <article className="narrow w-full">
      <a href="/messages">← Все диалоги</a>
      <h2>{c.name || c.kind}</h2>
      {c.mark && (
        <blockquote>
          Моё закрепление · {c.mark.body}{" "}
          <Act path="messages/mark" data={{ id, mid: c.mark.id, clear: true }}>
            Снять
          </Act>
        </blockquote>
      )}
      {other && !c.closed && <Intro key={id} id={id} me={me} />}
      <div className="row">
        <Act path="conversations/options" data={{ id, pinned: !c.pinned }}>
          {c.pinned ? "Открепить чат" : "Закрепить чат"}
        </Act>
        <Act path="conversations/options" data={{ id, muted: !c.muted }}>
          {c.muted ? "Включить уведомления" : "Без уведомлений"}
        </Act>
        <Act
          path="conversations/options"
          next="/messages"
          data={{ id, archived: !c.archived }}
        >
          {c.archived ? "Вернуть из архива" : "В архив"}
        </Act>
      </div>
      <details>
        <summary>Поиск в переписке</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            search(String(new FormData(e.currentTarget).get("q")).trim());
          }}
        >
          <input aria-label="Текст сообщения" name="q" required />
          <button>Найти</button>
        </form>
        {q && (
          <List
            key={q}
            path={"messages/find?id=" + id + "&q=" + encodeURIComponent(q)}
            render={(x) => (
              <p>
                {new Date(x.created).toLocaleString("ru")} · {x.body}
              </p>
            )}
          />
        )}
      </details>
      {more && (
        <button
          onClick={async () => {
            try {
              const r = await api(
                "messages?id=" + id + "&before=" + rows[0].id,
              );
              anchor.current = box.current?.scrollHeight || 0;
              if (r.chat.floor_id !== c.floor_id) return;
              generation.current++;
              oldest.current = r.rows.length === 40 ? r.rows[0].id : 0;
              merge(r.rows, c.floor_id);
              older(r.rows.length === 40);
            } catch (e) {
              flash(String(e));
            }
          }}
        >
          Ранее
        </button>
      )}
      <div className="stack max-h-[50vh] overflow-auto" ref={box}>
        {rows.map((m, i) => (
          <div
            key={m.id}
            className={
              m.uid === me.id ? "self-end bg-emerald-50 p-3 rounded-xl" : "p-3"
            }
          >
            {(!i ||
              new Date(rows[i - 1].created).toDateString() !==
                new Date(m.created).toDateString()) && (
              <h3>{new Date(m.created).toLocaleDateString("ru")}</h3>
            )}
            {m.quote && !m.removed && <blockquote>{m.quote}</blockquote>}
            <small>
              {m.edited && !m.removed && "Изменено · "}
              {m.name} · {new Date(m.created).toLocaleString("ru")}{" "}
              {m.uid === me.id &&
                c.readers?.some((p: number) => p >= m.id) &&
                " · прочитано"}
            </small>
            <p>{m.body}</p>
            {m.reactions?.map((r: Data, i: number) => (
              <span key={i}>{r.icon}</span>
            ))}
            {m.attachment && (
              <img alt="Вложение" src={"/api/v1/media?id=" + m.attachment} />
            )}
            {!m.removed && !c.closed && (
              <div className="row">
                <details>
                  <summary>Реакция и закрепление</summary>
                  {["👍", "❤️", "✅", ""].map((icon) => (
                    <Act
                      key={icon}
                      path="messages/mark"
                      data={{ id, mid: m.id, icon }}
                    >
                      {icon || "Убрать реакцию"}
                    </Act>
                  ))}
                  <Act path="messages/mark" data={{ id, mid: m.id }}>
                    Закрепить для себя
                  </Act>
                </details>
                <button className="alt" onClick={() => respond(m)}>
                  Ответить
                </button>
                {m.uid === me.id && (
                  <>
                    <button
                      className="alt"
                      onClick={() => {
                        const body = prompt("Изменить сообщение", m.body);
                        if (body)
                          send("messages/change", { id, mid: m.id, body });
                      }}
                    >
                      Изменить
                    </button>
                    <Act
                      confirmText="Удалить сообщение?"
                      path="messages/change"
                      data={{ id, mid: m.id, body: null }}
                    >
                      Удалить
                    </Act>
                  </>
                )}
              </div>
            )}
            {m.uid !== me.id && <Report kind="Сообщение" target={m.id} />}
          </div>
        ))}
      </div>
      {c.closed ? (
        "Диалог завершён"
      ) : (
        <>
          {reply && (
            <button className="alt" onClick={() => respond(undefined)}>
              Ответ на «{reply.body.slice(0, 100)}» ×
            </button>
          )}
          <Composer
            key={id}
            id={id}
            reply={reply}
            reset={() => respond(undefined)}
          />
        </>
      )}
      {other && (
        <div className="row">
          {!c.closed && (
            <>
              <Act path="groups/invite" data={{ id: other }} next="/group">
                Пригласить в группу
              </Act>
              <Act path="matches/end" data={{ id }}>
                Завершить контакт
              </Act>
            </>
          )}
          <Block id={other} />
        </div>
      )}
    </article>
  );
}
export function Filters({
  params,
  fields,
}: {
  params: URLSearchParams;
  fields: Field[];
}) {
  return (
    <details open={params.size > 0}>
      <summary>Фильтры и сортировка</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const p = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v) p.set(k, String(v));
          });
          location.search = p.toString() || "?";
        }}
      >
        <Fields
          fields={fields.map(([n, l, t]) => [n, l, t, true])}
          value={Object.fromEntries(params)}
        />
        <div className="row">
          <button>Применить</button>
          <a href={locationPath()}>Сбросить</a>
        </div>
      </form>
    </details>
  );
}
function locationPath() {
  return typeof window === "undefined" ? "/" : location.pathname;
}
export function People({ path, params, me, refData }: Data) {
  const [picked, pick] = useState<Data[]>([]);
  const scope = params.get("scope") || "all";
  if (path === "blocks")
    return (
      <>
        <h1>Настройки</h1>
        <Settings />
        <h2>Блокировки</h2>
        <List
          path="blocks"
          render={(x) => (
            <>
              {x.name}
              <Act path="unblock" data={{ id: x.id }}>
                Разблокировать
              </Act>
            </>
          )}
        />
        {me.role === "user" && (
          <Act
            path="deactivate"
            danger
            next="/"
            confirmText="Снять объявления, выйти из группы и отключить аккаунт? История останется."
          >
            Деактивировать аккаунт
          </Act>
        )}
        {me.role === "user" && (
          <details>
            <summary>Удалить аккаунт</summary>
            <p>
              Необратимо. Удалятся личные данные, сообщения и медиа, остановятся
              ваши заявки. История действий сторон, общие договорённости и аудит
              останутся. Для подтверждения введите УДАЛИТЬ.
            </p>
            <Form
              path="account/delete"
              next="/"
              title="Удалить навсегда"
              fields={[
                ["password", "Пароль", "password"],
                ["confirm", "Подтверждение", "text"],
              ]}
            />
          </details>
        )}
      </>
    );
  if (path === "notifications")
    return (
      <>
        <h1>Уведомления</h1>
        <Agenda />
        <nav>
          <a href="/notifications">Все</a>
          {[
            "unread",
            "messages",
            "group",
            "people",
            "applications",
            "housing",
          ].map((k, i) => (
            <a key={k} href={"/notifications?category=" + k}>
              {
                [
                  "Непрочитанные",
                  "Чаты",
                  "Группа",
                  "Соседи",
                  "Заявки",
                  "Жильё",
                ][i]
              }
            </a>
          ))}
        </nav>
        <Act
          path="notifications/clear"
          confirmText="Удалить все прочитанные уведомления?"
        >
          Очистить прочитанные
        </Act>
        <Act path="notifications/read">Прочитать все</Act>
        <List
          path={"notifications?" + params}
          poll
          render={(x) => (
            <>
              <time>{new Date(x.created).toLocaleString("ru")}</time>
              <a href={x.path}>{x.body} →</a>
              {!x.seen && (
                <Act path="notifications/read" data={{ id: x.id }}>
                  Прочитано
                </Act>
              )}
            </>
          )}
        />
      </>
    );
  if (path === "messages")
    return params.has("id") ? (
      <Thread key={params.get("id")} id={params.get("id")} me={me} />
    ) : (
      <>
        <h1>Сообщения</h1>
        <nav>
          <a href="/messages">Активные</a>
          <a href="/messages?archive=1">Архив</a>
        </nav>
        <List
          path={"conversations?" + params}
          poll
          render={(x) => (
            <a href={"/messages?id=" + x.id}>
              <h2>
                {x.name || x.kind} {x.unread > 0 && "· " + x.unread}
              </h2>
              {x.closed ? "Завершён" : x.body?.slice(0, 120) || "Написать →"}
            </a>
          )}
        />
      </>
    );
  if (me.state !== "Активна")
    return (
      <a className="btn" href="/profile">
        Заполните и активируйте анкету
      </a>
    );
  return (
    <>
      <h1>Соседи</h1>
      {picked.length > 0 && (
        <section>
          <h2>Сравнение · {picked.length}/3</h2>
          <div className="cards">
            {picked.map((p) => (
              <article key={p.id}>
                <strong>
                  {p.name} · {p.score}%
                </strong>
                <p>
                  {p.budget} ₽ · {p.window.join(" — ")}
                </p>
                <p>{p.common.join(", ") || "Район уточнить"}</p>
                <p>
                  Сон · {p.sleep}. Чистота {p.clean}, гости {p.guests}, шум{" "}
                  {p.noise}
                </p>
                <button
                  onClick={() => pick(picked.filter((x) => x.id !== p.id))}
                >
                  Убрать
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      <nav>
        {["all", "in", "out", "skip", "saved", "groups"].map((s, i) => (
          <a
            key={s}
            className={scope === s ? "active" : ""}
            href={"/people?scope=" + s}
          >
            {
              [
                "Поиск",
                "Входящие",
                "Отправленные",
                "Пропущенные",
                "Сохранённые",
                "Открытые группы",
              ][i]
            }
          </a>
        ))}
        <a href="/messages">Совпадения и чаты</a>
      </nav>
      {scope === "all" && !params.has("id") && (
        <details>
          <summary>Мои поиски соседей</summary>
          <Form
            fields={[["name", "Название", "text"]]}
            path="people/searches"
            extra={{
              filters: Object.fromEntries(
                [...params.entries()].filter(([k]) => k !== "scope"),
              ),
            }}
            title="Сохранить фильтры"
          />
          <List
            path="people/searches"
            render={(s) => (
              <>
                <a href={"/people?" + new URLSearchParams(s.filters)}>
                  {s.name}
                </a>
                <Act
                  path="searches/toggle"
                  data={{ id: s.id, name: s.name, enabled: !s.enabled }}
                >
                  {s.enabled ? "Приостановить" : "Возобновить"}
                </Act>
                <Act path="searches/remove" data={{ id: s.id }}>
                  Удалить
                </Act>
              </>
            )}
          />
        </details>
      )}
      {scope === "all" && (
        <Filters
          params={params}
          fields={[
            ["city", "Город", refData.cities.map((c: Data) => c.id)],
            ["district", "Район", refData.cities[0].districts],
            ["min", "Бюджет от", "number"],
            ["max", "До", "number"],
            ["from", "Въезд от", "date"],
            ["to", "До", "date"],
            ["goal", "Цель", [...goals]],
            ["pet", "Есть питомец", [...yes]],
            ["smoke", "Курит", [...yes]],
            ["months", "Срок в месяцах", "number"],
            ["hobby", "Интерес или увлечение", "text"],
            ["social", "Формат общения", [...socialLevels]],
            ["sort", "Сортировка", ["Совместимость", "Свежие", "Бюджет"]],
          ]}
        />
      )}
      <small>
        Процент отражает сходство предпочтений. Обсудите важные условия лично.
      </small>
      <List
        path={"people?" + params}
        render={(p) => (
          <>
            <div className="row">
              {p.avatar ? (
                <img
                  alt=""
                  className="avatar"
                  src={"/api/v1/media?id=" + p.avatar}
                />
              ) : (
                <span className="avatar">{p.name[0]}</span>
              )}
              <div>
                <h2>
                  {p.name} {p.age}
                </h2>
                <a
                  style={{ display: "block", marginBottom: 6 }}
                  href={"/people?id=" + p.id + "&scope=" + scope}
                >
                  Ссылка на анкету →
                </a>
                <strong>
                  {p.third ? "Группа ищет третьего · " : ""}
                  {p.score}% совпадения
                </strong>
              </div>
            </div>
            <p>
              {p.districts.join(", ") || p.city} · {p.budget} ₽<br />
              {p.startdate} — {p.enddate}
            </p>
            <small>
              {Object.entries(p.breakdown)
                .sort((a, b) => Number(b[1]) - Number(a[1]))
                .slice(0, 3)
                .map(([k, v]) => k + " " + v + "%")
                .join(" · ")}
            </small>
            <details>
              <summary>Открыть анкету</summary>
              <p>{p.bio}</p>
              {p.groupScores && (
                <p>
                  Совместимость по участникам · {p.groupScores.join("% / ")}%
                </p>
              )}
              {p.gallery?.map((id: string) => (
                <img
                  key={id}
                  className="cover"
                  alt="Фото анкеты"
                  src={"/api/v1/media?id=" + id}
                />
              ))}
              {Object.entries(p.extras || {}).map(([k, v]) => (
                <p key={k}>
                  {extraFields[k as keyof typeof extraFields]} · {String(v)}
                </p>
              ))}
              <p>
                Общее окно въезда · {p.window.join(" — ")}. Разница бюджетов{" "}
                {Math.abs(p.difference)} ₽.{" "}
                {p.common.join(", ") || "Уточните районы."}
              </p>
              {!p.extras?.social && (
                <p>
                  Формат общения не указан. Сколько времени хочется проводить
                  вместе?
                </p>
              )}
              {Object.entries(p.breakdown)
                .filter(([, v]) => Number(v) < 70)
                .map(([k]) => (
                  <p key={k}>Обсудите различия · {k}</p>
                ))}
              {p.goal} · {p.size} чел. · {p.sleep} режим
              <br />
              Курит — {p.smoke}, питомец — {p.pet}
              <br />
              Чистота {p.clean}, шум {p.noise}, гости {p.guests}
              {Object.entries(p.breakdown).map(([k, v]) => (
                <p key={k}>
                  {k} · {String(v)}%
                </p>
              ))}
              <Form
                path="people/save"
                extra={{ id: p.id }}
                fields={[["note", "Личная заметка", "textarea", true]]}
                value={{ note: p.note }}
                title={p.saved ? "Сохранить заметку" : "Сохранить кандидата"}
              />
              {p.saved && (
                <Act
                  path="people/save"
                  data={{ id: p.id, remove: true }}
                  confirmText="Удалить вместе с заметкой?"
                >
                  Удалить из сохранённых
                </Act>
              )}
              <button
                disabled={
                  picked.length >= 3 || picked.some((x) => x.id === p.id)
                }
                onClick={() => pick([...picked, p])}
              >
                К сравнению
              </button>
              <Report target={p.id} kind="Анкета" />
              <Block id={p.id} />
            </details>
            <div className="row">
              {scope === "out" || scope === "skip" ? (
                <Act path="interests" data={{ id: p.id, action: "undo" }}>
                  Отменить
                </Act>
              ) : (
                <>
                  <Act path="interests" data={{ id: p.id, action: "like" }}>
                    Интересно
                  </Act>
                  <Act path="interests" data={{ id: p.id, action: "skip" }}>
                    Пропустить
                  </Act>
                </>
              )}
            </div>
          </>
        )}
      />
    </>
  );
}
