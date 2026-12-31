import { messageQuery, responseSchemas } from "../../../packages/contracts/api";
import type { z } from "zod";
async function readMessages(
  input: z.output<typeof messageQuery>,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(messageQuery.parse(input)))
    params.set(key, String(value));
  return responseSchemas["GET messages"].parse(
    await api<unknown>("messages?" + params, undefined, signal),
  );
}
import { useEffect, useState, useRef } from "react";
import { Act, List, Data, api, flash } from "./ui";
import { useAction, useData } from "./ui";
import { Intro } from "./intro";
import { Block, Report } from "./contact";
type Message = z.output<
  (typeof responseSchemas)["GET messages"]
>["rows"][number];
function Composer({
  id,
  reply,
  reset,
}: {
  id: string;
  reply?: Message;
  reset: () => void;
}) {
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
  const [reply, respond] = useState<Message>(),
    [q, search] = useState("");
  const send = useAction();
  const {
    box,
    anchor,
    rows,
    c,
    error,
    more,
    older,
    oldest,
    generation,
    merge,
  } = useThread(id, me);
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
              const r = await readMessages({ id, before: rows[0].id });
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
            {m.reactions?.map((r, i) => (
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
export function Messages({ me, params }: Data) {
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
}

function useThread(id: string, me: Data) {
  const box = useRef<HTMLDivElement>(null),
    anchor = useRef(0),
    last = useRef(0);
  const [rows, set] = useState<Message[]>([]),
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
  function merge(items: Message[], floor: number) {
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
    const request = new AbortController();
    let stream: EventSource | undefined,
      reconnect: ReturnType<typeof setTimeout> | undefined,
      connected = false,
      busy = false,
      pending = false,
      backoff = 1000;
    function wake() {
      if (stop || document.hidden) return;
      if (busy) {
        pending = true;
        return;
      }
      clearTimeout(timer);
      void poll();
    }
    function connect() {
      if (stop || !window.EventSource) return;
      stream = new EventSource(
        "/api/v1/messages/stream?id=" + encodeURIComponent(id),
      );
      stream.onmessage = (e) => {
        if (e.data === "revoked") {
          stop = true;
          clearTimeout(timer);
          request.abort();
          stream?.close();
          connected = false;
          set([]);
          err("Диалог недоступен");
          return;
        }
        connected = true;
        backoff = 1000;
        wake();
      };
      stream.onerror = () => {
        stream?.close();
        connected = false;
        if (stop) return;
        reconnect = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, 30000);
        wake();
      };
    }
    async function poll() {
      busy = true;
      pending = false;
      if (!document.hidden)
        try {
          const before = generation.current;
          const r = await readMessages(
            {
              id,
              ...(revision == null
                ? {}
                : { since: revision, lowest: oldest.current }),
            },
            request.signal,
          );
          if (stop) return;
          if (floor !== -1 && floor !== r.chat.floor_id) {
            revision = undefined;
            oldest.current = 0;
            set([]);
            pos = 0;
            floor = -1;
            busy = false;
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
            const end = Math.max(...r.rows.map((m) => m.id));
            if (end > pos) {
              await api("messages/read", { id, pos: end });
              pos = end;
            }
          }
          if (before === generation.current) revision = r.revision;
          delay = r.revision < r.chat.sync_rev ? 100 : connected ? 20000 : 3000;
        } catch (e) {
          if (!stop) {
            err(String(e));
            delay = Math.min(delay * 2, 30000);
          }
        }
      busy = false;
      if (!stop) timer = setTimeout(poll, pending ? 0 : delay);
    }
    void poll();
    connect();
    document.addEventListener("visibilitychange", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      request.abort();
      stream?.close();
      clearTimeout(reconnect);
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);
  return {
    box,
    anchor,
    rows,
    c,
    error,
    more,
    older,
    oldest,
    generation,
    merge,
  };
}
