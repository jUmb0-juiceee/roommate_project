import { useEffect, useState } from "react";
import { Act, List, Data, Form, Fields, api, flash, Field } from "./ui";
import { useAction } from "./ui";
import { Settings } from "./settings";
import { goals, yes } from "../../../packages/contracts";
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
function Composer({ id }: { id: string }) {
  const send = useAction();
  const [busy, set] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          fd = new FormData(form),
          file = fd.get("file") as File;
        set(true);
        try {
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
              attachment,
            })
          )
            form.reset();
        } catch (e) {
          flash(String(e));
        } finally {
          set(false);
        }
      }}
    >
      <label>
        Сообщение
        <textarea name="body" maxLength={3000} required />
      </label>
      <label>
        Фото с подписью
        <input
          type="file"
          name="file"
          accept="image/png,image/jpeg,image/webp"
        />
      </label>
      <button disabled={busy}>{busy ? "Отправляем…" : "Отправить"}</button>
    </form>
  );
}
function Thread({ id, me }: Data) {
  const [rows, set] = useState<Data[]>([]),
    [c, chat] = useState<Data>(),
    [error, err] = useState(""),
    [more, older] = useState(false);
  useEffect(() => {
    let stop = false,
      pos = 0,
      timer: ReturnType<typeof setTimeout>,
      delay = 3500;
    async function poll() {
      if (!document.hidden)
        try {
          const r = await api("messages?id=" + id + "&after=" + pos);
          if (stop) return;
          chat(r.chat);
          err("");
          delay = 3500;
          if (!pos) older(r.rows.length === 40);
          if (r.rows.length) {
            set((prev) => [...prev, ...r.rows]);
            pos = r.rows.at(-1).id;
            await api("messages/read", { id, pos });
          }
        } catch (e) {
          err(String(e));
          delay = Math.min(delay * 2, 30000);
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
      {more && (
        <button
          onClick={async () => {
            try {
              const r = await api(
                "messages?id=" + id + "&before=" + rows[0].id,
              );
              set((prev) => [...r.rows, ...prev]);
              older(r.rows.length === 40);
            } catch (e) {
              flash(String(e));
            }
          }}
        >
          Ранее
        </button>
      )}
      <div
        className="stack max-h-[50vh] overflow-auto"
        ref={(el) => {
          if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 220)
            el.scrollTop = el.scrollHeight;
        }}
      >
        {rows.map((m) => (
          <div
            key={m.id}
            className={
              m.uid === me.id ? "self-end bg-emerald-50 p-3 rounded-xl" : "p-3"
            }
          >
            <small>
              {m.name} · {new Date(m.created).toLocaleString("ru")}
            </small>
            <p>{m.body}</p>
            {m.attachment && (
              <img alt="Вложение" src={"/api/v1/media?id=" + m.attachment} />
            )}
            {m.uid !== me.id && <Report kind="Сообщение" target={m.id} />}
          </div>
        ))}
      </div>
      {c.closed ? "Диалог завершён" : <Composer id={id} />}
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
        <Act path="notifications/read">Прочитать все</Act>
        <List
          path="notifications"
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
      <Thread id={params.get("id")} me={me} />
    ) : (
      <>
        <h1>Сообщения</h1>
        <List
          path="conversations"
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
      <nav>
        {["all", "in", "out", "skip"].map((s, i) => (
          <a
            key={s}
            className={scope === s ? "active" : ""}
            href={"/people?scope=" + s}
          >
            {["Поиск", "Входящие", "Отправленные", "Пропущенные"][i]}
          </a>
        ))}
        <a href="/messages">Совпадения и чаты</a>
      </nav>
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
            ["sort", "Сортировка", ["Совместимость", "Свежие"]],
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
                <strong>{p.third?"Группа ищет третьего · ":""}{p.score}% совпадения</strong>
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
