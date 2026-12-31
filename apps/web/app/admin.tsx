import { Act, List, Form, Data, useData } from "./ui";
import { Analytics } from "./settings";
import { Listing } from "./listing";
export function Admin({ params, me }: Data) {
  const tab = params.get("tab") || "listings",
    admin = me.role === "admin",
    stats = useData(admin ? "admin/overview" : "");
  const modules = useData<Data[]>(admin ? "modules" : "");
  const q = encodeURIComponent(params.get("q") || "");
  return (
    <>
      <h1>Управление</h1>
      {admin && (
        <details>
          <summary>Экспериментальные модули</summary>
          <p>Отключение сохраняет данные.</p>
          {modules.data?.map((m) => (
            <p key={m.name}>
              {m.name}{" "}
              <Act
                path="admin/modules"
                data={{ name: m.name, enabled: !m.enabled }}
              >
                {m.enabled ? "Отключить" : "Включить"}
              </Act>
            </p>
          ))}
        </details>
      )}
      <nav>
        {[
          "listings",
          "reports",
          "users",
          ...(admin ? ["audit", "feedback"] : []),
        ].map((t, i) => (
          <a key={t} href={"/admin?tab=" + t}>
            {["Объявления", "Жалобы", "Пользователи", "Аудит", "Обращения"][i]}
          </a>
        ))}
      </nav>
      {admin && <Analytics params={params} />}
      {stats.data && (
        <details>
          <summary>Всего в базе · текущие счётчики</summary>
          {Object.entries(stats.data).map(([k, v]) => (
            <p key={k}>
              {k} · {String(v)}
            </p>
          ))}
        </details>
      )}
      {tab === "users" ? (
        <form>
          <input type="hidden" name="tab" value={tab} />
          <label>
            Имя или ID
            <input name="q" />
          </label>
          <label>
            Роль
            <select name="role">
              <option value="">Любая</option>
              <option>user</option>
              <option>moderator</option>
              <option>admin</option>
            </select>
          </label>
          <label>
            Статус
            <select name="status">
              <option value="">Любой</option>
              <option>active</option>
              <option>suspended</option>
              <option>inactive</option>
              <option>deleted</option>
            </select>
          </label>
          <button>Искать</button>
        </form>
      ) : (
        !["audit", "feedback"].includes(tab) && (
          <nav>
            {(tab === "reports"
              ? ["Открыта", "В работе", "Решена", "Отклонена"]
              : ["На проверке", "Опубликовано", "Отклонено", "Снято"]
            ).map((s) => (
              <a key={s} href={"/admin?tab=" + tab + "&q=" + s}>
                {s}
              </a>
            ))}
          </nav>
        )
      )}
      <List
        path={
          "admin/" +
          encodeURIComponent(tab) +
          (tab === "users"
            ? "?role=" +
              encodeURIComponent(params.get("role") || "") +
              "&status=" +
              encodeURIComponent(params.get("status") || "") +
              "&q=" +
              q
            : q
              ? "?" + (tab === "listings" ? "state" : "q") + "=" + q
              : "")
        }
        render={(x) =>
          tab === "feedback" ? (
            <>
              <p>
                {x.category} · {x.body}
              </p>
              {x.replies?.map((r: Data, i: number) => (
                <p key={i}>
                  {r.staff ? "Поддержка" : "Пользователь"} · {r.body}
                </p>
              ))}
              <Act path="feedback/close" data={{ id: x.id }}>
                Закрыть обращение
              </Act>
              {!x.response && (
                <Form
                  path="admin/feedback"
                  fields={[["body", "Ответ", "textarea"]]}
                  title="Ответить"
                  extra={{ id: x.id }}
                />
              )}
            </>
          ) : tab === "listings" ? (
            <Listing l={x} scope="admin" />
          ) : tab === "audit" ? (
            <>
              <time>{new Date(x.created).toLocaleString("ru")}</time>
              {x.actor} → {x.target}
              <strong>{x.action}</strong>
              <p>{x.reason}</p>
            </>
          ) : (
            <>
              {tab === "users" ? (
                <>
                  <h2>{x.name}</h2>
                  {x.id} · {x.role} · {x.status}
                  <small>
                    {x.recent} действий за час{" "}
                    {x.recent >= 60 ? "· повышенная активность" : ""}
                  </small>
                </>
              ) : (
                <>
                  <h2>
                    {x.kind} · {x.state}
                  </h2>
                  {x.target}
                  <p>{x.context}</p>
                  <small>
                    Приоритет {x.priority} ·{" "}
                    {x.assigned === me.id
                      ? "У меня"
                      : x.assigned
                        ? "Назначена"
                        : "Свободна"}
                  </small>
                  {!x.assigned && ["Открыта", "В работе"].includes(x.state) && (
                    <Form
                      path="admin/assign"
                      extra={{ id: x.id }}
                      fields={[["priority", "Приоритет", ["1", "2", "3"]]]}
                      title="Взять жалобу"
                    />
                  )}
                  <p>{x.reason}</p>
                </>
              )}
              {(tab === "users"
                ? x.id !== me.id &&
                  (admin || x.role === "user") &&
                  !["inactive", "deleted"].includes(x.status)
                : ["Открыта", "В работе"].includes(x.state)) && (
                <Form
                  path={"admin/" + tab}
                  extra={{ id: x.id }}
                  fields={[
                    [
                      "action",
                      "Действие",
                      tab === "users"
                        ? [
                            x.status === "active" ? "suspend" : "restore",
                            ...(admin ? ["user", "moderator", "admin"] : []),
                          ]
                        : ["В работе", "Решена", "Отклонена"],
                    ],
                    ["reason", "Основание", "text"],
                  ]}
                  title="Подтвердить"
                />
              )}
            </>
          )
        }
      />
    </>
  );
}
