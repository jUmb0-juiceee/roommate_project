import { Messages } from "./messages";
import { Preferences, Inbox } from "./preferences";
import { useState } from "react";
import { Act, List, Data, Form, Fields, Field } from "./ui";
import {
  goals,
  yes,
  extraFields,
  socialLevels,
} from "../../../packages/contracts";
import { Block, Report } from "./contact";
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
  if (path === "blocks") return <Preferences me={me} />;
  if (path === "notifications") return <Inbox params={params} />;
  if (path === "messages") return <Messages me={me} params={params} />;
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
