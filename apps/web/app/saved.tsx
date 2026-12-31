import { Evidence } from "./evidence";
import { Tracker, stages } from "./tracker";
import { equipment } from "../../../packages/contracts";
import { useState } from "react";
import { Data, Field, Form, Act, List, useData } from "./ui";
import { Allocation } from "./settings";
import { Listing, rub } from "./listing";
export const linkFields: Field[] = [
  ["url", "Внешняя ссылка", "url"],
  ["title", "Название", "text"],
  ["price", "Аренда, ₽", "number"],
  ["note", "Личная заметка (не копируется)", "textarea", true],
  ["source", "Источник", "text", true],
  ["kind", "Тип", ["Квартира", "Комната", "Место"], true],
  ["city", "Город", "text", true],
  ["district", "Район", "text", true],
  ["address", "Примерное расположение", "text", true],
  ["utility", "КУ в месяц, ₽", "number", true],
  ["regular", "Прочие в месяц, ₽", "number", true],
  ["deposit", "Залог, ₽", "number", true],
  ["commission", "Комиссия, ₽", "number", true],
  ["once", "Другие разовые, ₽", "number", true],
  ["area", "Площадь, м²", "number", true],
  ["rooms", "Комнаты", "number", true],
  ["beds", "Спальные места", "number", true],
  ["capacity", "Вместимость", "number", true],
  ["available", "Въезд с", "date", true],
  ["months", "Минимум месяцев", "number", true],
  ["sharing", "Совместная аренда", ["Да", "Нет", "Уточнить"], true],
  ["equipment", "Мебель, техника и удобства", "textarea", true],
  ["limits", "Ограничения", "textarea", true],
  ["description", "Описание", "textarea", true],
  ["pros", "Преимущества", "textarea", true],
  ["cons", "Недостатки", "textarea", true],
  ["checked", "Дата ручной проверки", "date", true],
  [
    "availability",
    "Доступность",
    ["Доступно", "Недоступно", "Нужно проверить"],
    true,
  ],
];
export function Saved({ me, g, group = false, leader }: Data) {
  const [ids, set] = useState<string[]>([]),
    [collection, selectSet] = useState<Data | null>(null);
  const [stage, filterStage] = useState(""),
    [compact, toggle] = useState(false);
  const [filter, search] = useState("");
  const [folder, choose] = useState("");
  const team = useData(!group ? "groups" : "");
  return (
    <>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          choose(String(f.get("folder")).trim());
          search(
            new URLSearchParams({
              q: String(f.get("q")),
              source: String(f.get("source")),
            }).toString() + "&",
          );
        }}
      >
        <label>
          Моя папка
          <input name="folder" maxLength={80} />
        </label>
        <label>
          Поиск по названию или метке
          <input name="q" maxLength={80} />
        </label>
        <label>
          Источник
          <select name="source">
            <option value="">Все</option>
            <option>ROOMMATE</option>
            <option>Внешние</option>
          </select>
        </label>
        <button>Применить фильтры</button>
        <button
          type="reset"
          onClick={() => {
            choose("");
            search("");
            filterStage("");
          }}
        >
          Все варианты
        </button>
      </form>
      <label>
        Этап поиска
        <select value={stage} onChange={(e) => filterStage(e.target.value)}>
          <option value="">Все этапы</option>
          {stages.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={compact}
          onChange={(e) => toggle(e.target.checked)}
        />
        Компактный список
      </label>
      <details>
        <summary>Мои сохранённые сравнения</summary>
        <List
          path={"comparisons?group=" + Number(group)}
          render={(x) => (
            <>
              <h3>{x.title}</h3>
              {x.items.length ? (
                <button
                  onClick={() => {
                    set(x.items);
                    selectSet(x);
                  }}
                >
                  Открыть · {x.items.length}
                </button>
              ) : (
                <p>Все варианты удалены</p>
              )}
              <Act path="comparisons/remove" data={{ id: x.id }}>
                Удалить сравнение
              </Act>
            </>
          )}
        />
      </details>
      {ids.length > 0 && (
        <>
          <h2>Сравнение · {ids.length} из 3</h2>
          <Form
            path="comparisons"
            key={collection ? collection.id + collection.version : "new"}
            saved={(data) => {
              if (collection)
                selectSet({
                  ...collection,
                  version: collection.version + 1,
                  title: data.get("title"),
                });
            }}
            value={collection ?? {}}
            title={collection ? "Обновить набор" : "Сохранить набор"}
            fields={[["title", "Название сравнения", "text"]]}
            extra={{
              ids,
              group,
              id: collection?.id,
              version: collection?.version,
            }}
          />
          {collection && (
            <button onClick={() => selectSet(null)}>Сохранить как новый</button>
          )}
          <button
            onClick={() => {
              set([]);
              selectSet(null);
            }}
          >
            Очистить выбор
          </button>
          <Compare ids={ids} group={group} />
        </>
      )}
      <List
        key={folder + stage + filter}
        path={
          "saved?" +
          filter +
          (stage ? "stage=" + encodeURIComponent(stage) + "&" : "") +
          (group ? "group=1&" : "") +
          (folder ? "folder=" + encodeURIComponent(folder) : "")
        }
        poll={group}
        render={(s) => (
          <SavedCard
            s={s}
            me={me}
            g={g}
            team={team}
            leader={leader}
            group={group}
            compact={compact}
            ids={ids}
            set={set}
          />
        )}
      />
    </>
  );
}

function SavedCard({
  s,
  me,
  g,
  team,
  leader,
  group,
  compact,
  ids,
  set,
}: Data & { ids: string[]; set: (value: string[]) => void }) {
  return compact ? (
    <>
      <strong>{s.listing?.title || s.title}</strong>
      <Tracker s={s} g={g} />
    </>
  ) : (
    <>
      <Tracker s={s} g={g} />
      {(s.listing?.live || s.url) && (
        <label>
          <input
            type="checkbox"
            checked={ids.includes(s.id)}
            disabled={ids.length === 3 && !ids.includes(s.id)}
            onChange={(e) =>
              set(
                e.target.checked
                  ? [...ids, s.id]
                  : ids.filter((k) => k !== s.id),
              )
            }
          />{" "}
          Сравнить
        </label>
      )}
      <details>
        <summary>
          Личная заметка {s.folder && " · " + s.folder} {s.tags}
        </summary>
        <Form
          path="saved/label"
          extra={{ id: s.id }}
          value={s}
          fields={[
            ["folder", "Папка", "text", true],
            ["tags", "Метки", "text", true],
            ["private_note", "Только для меня", "textarea", true],
          ]}
          title="Сохранить заметку"
        />
      </details>
      {group && <small>Добавил участник · {s.name}</small>}
      {s.lid ? (
        <Listing l={s.listing} me={me} group={group} scope="saved" />
      ) : (
        <>
          <h2>
            {s.title} · {s.price} ₽
          </h2>
          <strong>
            Информация добавлена пользователем и не проверена ROOMMATE
          </strong>
          <Evidence
            me={me}
            row={s}
            canEdit={!group || leader || s.uid === me.id}
          />
          <p>{s.note}</p>
          <details>
            <summary>
              Условия · {s.ext.availability || "Нужно проверить"}
            </summary>
            {linkFields.slice(4).map(([k, label]) => (
              <p key={k}>
                {label} · {s.ext[k] ?? "Неизвестно"}
              </p>
            ))}
          </details>
          <a
            className="btn"
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Открыть источник ↗
          </a>
          <p>Вне сервиса · со слов пользователя · {s.tracking}</p>
          {!["Отказ", "Съехались", "Архив"].includes(s.tracking) && (
            <Form
              path="tracking"
              title="Обновить вручную"
              extra={{ id: s.id }}
              fields={[
                [
                  "action",
                  "Статус",
                  [
                    ...((
                      {
                        Сохранено: ["Связались"],
                        Связались: ["Просмотр запланирован"],
                        "Просмотр запланирован": ["Посмотрели"],
                        Посмотрели: ["Съехались"],
                      } as Data
                    )[s.tracking] ?? ["Связались"]),
                    "Отказ",
                  ],
                ],
              ]}
            />
          )}
          {(!group || leader || s.uid === me.id) && (
            <>
              <details>
                <summary>Изменить ссылку</summary>
                <Form
                  path="bookmarks"
                  key={s.ext_version}
                  extra={{ id: s.id, version: s.ext_version }}
                  value={{ ...s, ...s.ext }}
                  fields={
                    group
                      ? linkFields.filter((x) => x[0] !== "note")
                      : linkFields
                  }
                  title="Сохранить"
                />
              </details>
              {team.data?.id && (
                <Act
                  path="saved/add"
                  data={{ id: s.id, external: true, group: true }}
                  confirmText="Вся группа увидит ссылку, цену, расположение и все условия карточки. Личная заметка, метки и папка останутся у вас. Создать отдельную копию?"
                >
                  Поделиться с группой
                </Act>
              )}
            </>
          )}
        </>
      )}
      {group &&
        s.listing?.live &&
        s.listing.occupants > 1 &&
        s.listing.costs[s.listing.occupants - 1] &&
        !s.listing.costs[s.listing.occupants - 1].monthlyUnknown && (
          <Allocation id={s.id} me={me} />
        )}
      {group && (
        <>
          {s.listing?.live && s.revision !== s.listing.revision && (
            <strong>Условия изменились. Проверьте голоса.</strong>
          )}
          <details>
            <summary>Обсуждение</summary>
            <Form
              path="discussion"
              fields={[["body", "Комментарий", "textarea"]]}
              extra={{ id: s.id }}
              title="Добавить комментарий"
            />
            <List
              poll
              path={"discussion?id=" + s.id}
              render={(x) => (
                <p>
                  {x.name} · {new Date(x.created).toLocaleString("ru")}
                  <br />
                  {x.body}
                </p>
              )}
            />
          </details>
          <details>
            <summary>История решений</summary>
            <List
              path={"decisions?id=" + s.id}
              render={(x) => (
                <p>
                  {new Date(x.created).toLocaleString("ru")} ·{" "}
                  {x.choice
                    ? x.choice + " " + x.note
                    : "Доли " +
                      Object.values(x.shares)
                        .map((v) => rub(Number(v)))
                        .join(" / ") +
                      " · подтверждений " +
                      x.approvals}
                </p>
              )}
            />
          </details>
          {s.votes.map((v: Data) => (
            <p key={v.uid}>
              {v.name} · {v.choice} {v.note}{" "}
              {s.lid && v.revision !== s.listing.revision && "· ранее"}
            </p>
          ))}
          <Form
            path="vote"
            extra={{ id: s.id, revision: s.listing?.revision }}
            fields={[
              ["choice", "Голос", ["За", "Против", "Обсудить", "Снять"]],
              ["note", "Заметка", "text", true],
            ]}
            title="Голосовать"
          />
        </>
      )}
      {(!group || leader || s.uid === me.id) && (
        <Act
          path="saved/remove"
          data={{ id: s.id }}
          confirmText="Удалить из списка?"
        >
          Удалить
        </Act>
      )}
    </>
  );
}
function Compare({ ids, group }: { ids: string[]; group: boolean }) {
  const result = useData<Data[]>(
    "compare?ids=" + ids.join(",") + (group ? "&group=1" : ""),
    group,
  );
  const plan = useData<Data[]>(group ? "plan/summary" : "", group);
  const extras =
    plan.data
      ?.filter((x) => ["Переезд", "Покупки"].includes(x.kind))
      .reduce((acc, x) => acc + x.planned, 0) || 0;
  if (!result.data) return <p>{result.error?.message || "Загрузка…"}</p>;
  const diff = (get: (r: Data) => unknown) =>
    new Set(result.data?.map(get)).size > 1;
  const differences = [
    ["Аренда", diff((r) => r.rent)],
    ["Район", diff((r) => r.district)],
    ["Площадь", diff((r) => r.details.area)],
    ["Залог", diff((r) => r.details.deposit)],
    ["Срок", diff((r) => r.details.months)],
    ["Въезд", diff((r) => r.available)],
  ]
    .filter((x) => x[1])
    .map((x) => x[0]);
  return (
    <section className="cards">
      {result.data.map((x) => {
        const c = x.costs[x.occupants - 1];
        return (
          <article key={x.id}>
            <h3>{x.title}</h3>
            {!!differences.length && (
              <small>Различаются · {differences.join(", ")}</small>
            )}
            <p>Совместная аренда · {x.details.sharing || "Уточнить"}</p>
            {x.external && (
              <>
                <strong>
                  Информация добавлена пользователем и не проверена ROOMMATE
                </strong>
                <p>
                  {x.ext.source} · {x.ext.kind || "Тип не указан"} ·{" "}
                  {x.ext.availability || "Нужно проверить"}
                </p>
                <p>
                  {x.ext.equipment} {x.ext.limits}
                </p>
                <p>
                  Плюсы · {x.ext.pros || "?"}
                  <br />
                  Минусы · {x.ext.cons || "?"}
                </p>
              </>
            )}
            <p>
              Аренда {x.rent} ₽ · КУ{" "}
              {x.external
                ? (x.ext.utility ?? "?")
                : x.details.utilities === "Отдельно"
                  ? x.details.utility
                  : x.details.utilities}{" "}
              · прочие {x.external ? (x.ext.regular ?? "?") : x.details.regular}{" "}
              · залог {x.details.deposit ?? "?"} · комиссия{" "}
              {x.external ? (x.ext.commission ?? "?") : x.details.fee}
            </p>
            <span>
              {x.details.metro || "Метро уточнить"} · {x.details.area || "?"} м²
              · {x.details.rooms || "?"} комн. · от {x.details.months || "?"}{" "}
              мес.
            </span>
            <span>
              {Object.entries(equipment)
                .filter(([k]) => x.details[k] === "Да")
                .map(([, label]) => label)
                .join(" · ") || "Оснащение уточнить"}
            </span>
            <span>
              {x.city} {x.district || "Район уточнить"} · с {x.available || "?"}{" "}
              · до {x.external ? (x.ext.capacity ?? "?") : x.capacity} чел.
            </span>
            {c ? (
              <>
                <strong>
                  Месяц · {c.monthlyUnknown ? "от " : ""}
                  {rub(c.monthly)}
                </strong>
                <span>
                  Въезд · {c.entryUnknown ? "от " : ""}
                  {rub(c.entry)}
                </span>
                <p>
                  {c.monthlyUnknown && "Доли от "}
                  {c.shares.map(rub).join(" / ")} · {c.fit}{" "}
                  {c.agreed
                    ? "· согласованные доли"
                    : c.customPending
                      ? "· предложение не подтверждено, показано поровну"
                      : ""}
                  {c.conflicts.concat(c.reasons).map((reason: string) => (
                    <span className="block" key={reason}>
                      {reason}
                    </span>
                  ))}
                </p>
                {extras > 0 && (
                  <p>
                    С переездом и покупками · {c.entryUnknown ? "от " : ""}
                    {rub(c.entry + extras)}. Из них {rub(extras)} по плану
                    группы, без изменения долей.
                  </p>
                )}
                {c.entryUnknown && <strong>Уточните расходы</strong>}
              </>
            ) : (
              "Недостаточно мест"
            )}
            {x.votes.map((v: Data) => (
              <span key={v.name + v.choice}>
                {v.name} · {v.choice}{" "}
                {v.revision !== x.revision ? "до изменений" : ""}
              </span>
            ))}
            {x.request && (
              <span>
                {x.request.state} · подтверждений {x.request.approvals}
              </span>
            )}
          </article>
        );
      })}
    </section>
  );
}
