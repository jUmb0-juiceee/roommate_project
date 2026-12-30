import { Evidence } from "./evidence";
import { Tracker, stages } from "./tracker";
import { equipment } from "../../../packages/contracts";
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { Data, Field, Fields, Form, Act, List, useAction, useData } from "./ui";
import { Report, Filters } from "./people";
import { Upload } from "./identity";
import { Allocation } from "./settings";
import { Apply } from "./journey";
const kinds = ["Квартира", "Комната", "Место"],
  yes = ["Да", "Нет"],
  sharing = [...yes, "Уточнить"];
function Editor({ l = {}, refData }: Data) {
  const [photos, set] = useState<string[]>(l.photos || []);
  const send = useAction();
  const defaults = {
    city: refData.cities[0].id,
    regular: 0,
    once: 0,
    contact: "Чат платформы",
    ...l,
    ...l.details,
    rights: false,
    permission: false,
  };
  const { register, watch } = useForm<Data>({ defaultValues: defaults });
  const head: Field[] = [
    ["title", "Заголовок", "text"],
    ["kind", "Тип и единица аренды", kinds],
    ["city", "Город", refData.cities.map((c: Data) => c.id)],
    ["district", "Район", refData.cities[0].districts],
    ["available", "Свободно с", "date"],
    ["capacity", "Вместимость", "number"],
    ["rent", "Аренда, ₽/мес. за единицу", "number"],
  ];
  const tail: Field[] = [
    ["role", "Ваша роль", ["Собственник", "Представитель", "Жилец"]],
    ["description", "Описание от 5 символов", "textarea"],
    ["location", "Ориентир без адреса", "text", true],
    ["metro", "Метро", "text", true],
    ["rooms", "Комнат", "number", true],
    ["area", "Площадь, м²", "number", true],
    ["floor", "Этаж", "number", true],
    ["floors", "Этажность", "number", true],
    ["bath", "Санузел", ["Раздельный", "Совмещённый"], true],
    ["guestPolicy", "Правила для гостей", "text", true],
    ...Object.entries(equipment).map(([k, label]): Field => [
      k,
      label,
      yes,
      true,
    ]),
    ["months", "От скольких месяцев", "number"],
    ["furniture", "Мебель", yes],
    ["pet", "Можно питомцев", yes],
    ["smoke", "Можно курить", yes],
    ["sharing", "Совместная аренда", sharing],
    ["contact", "Как связаться без контактов", "text"],
    ["utilities", "Коммунальные", ["Включены", "Отдельно", "Неизвестно"]],
    ["utility", "Отдельные КУ, ₽", "number", watch("utilities") !== "Отдельно"],
    ["deposit", "Залог, ₽ (пусто — неизвестно)", "number", true],
    ["fee", "Комиссия", ["Нет", "Процент", "Сумма", "Неизвестно"]],
    [
      "amount",
      "Размер в ₽ или % аренды",
      "number",
      !["Сумма", "Процент"].includes(watch("fee")),
    ],
    ["regular", "Другие в месяц, ₽", "number"],
    ["once", "Другие при въезде, ₽", "number"],
    ["rights", "Есть права на материалы и публикацию", "checkbox"],
    [
      "permission",
      "Получено разрешение на подселение",
      "checkbox",
      watch("role") !== "Жилец",
    ],
  ];
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const read = (fields: Field[]) =>
          Object.fromEntries(
            fields.filter(([k]) => fd.has(k)).map(([k]) => [k, fd.get(k)]),
          );
        send(
          "listings",
          {
            ...read(head),
            details: read(tail),
            photos,
            id: l.id,
            revision: l.revision,
          },
          "/listings",
        );
      }}
    >
      <h2>{l.id ? "Изменить объявление" : "Новое объявление"}</h2>
      <Fields fields={head} register={register} />
      <small>
        Для места аренда умножается на число жильцов. Остальные суммы вводите за
        весь объект. Декларация прав не является проверкой.
      </small>
      <Fields fields={tail} register={register} />
      <Upload ids={photos} onChange={set} max={8} />
      <button>Сохранить объявление</button>
    </form>
  );
}
const rub = (v: number) => (v / 100).toLocaleString("ru") + " ₽";
export function Listing({ l, me, scope, group = false }: Data) {
  const [n, set] = useState(l.occupants);
  const [show, expand] = useState(false);
  const prices = useData<Data[]>(
    show && l.live ? "listings/prices?id=" + l.id : "",
  );
  const stats = useData(
    show && scope === "listings" ? "listings/stats?id=" + l.id : "",
  );
  const team = useData(
    me && !group && scope !== "admin" && scope !== "listings" ? "groups" : "",
  );
  if (!l.live && scope === "saved") return <p>{l.title} · больше недоступно</p>;
  const d = l.details,
    c = l.costs[n - 1],
    id = l.id;
  return (
    <>
      {l.photos.length ? (
        <img
          className="cover"
          src={"/api/v1/media?id=" + l.photos[0]}
          alt={l.title}
        />
      ) : (
        <div className="cover">Без фото</div>
      )}
      <small>
        {l.kind} · {d.role} ·{" "}
        {l.live
          ? "до " + new Date(l.expires).toLocaleDateString("ru")
          : l.state === "Опубликовано"
            ? "Истекло"
            : l.state}
      </small>
      <h2>{l.title}</h2>
      {l.live && <a href={"/housing?id=" + l.id}>Открыть объявление →</a>}
      <strong>
        {l.rent.toLocaleString("ru")} ₽ / мес. ·{" "}
        {l.kind === "Место"
          ? "за место"
          : l.kind === "Комната"
            ? "за комнату"
            : "за квартиру"}
      </strong>
      <p>
        {l.district} {d.metro} · {d.rooms || "—"} комн. · до {l.capacity} чел.
        <br />С {l.available} · от {d.months} мес.
      </p>
      {l.reason && <p>{l.reason}</p>}
      {!group && (
        <label>
          Жильцов
          <select value={n} onChange={(e) => set(+e.target.value)}>
            {l.costs.map((x: Data) => (
              <option key={x.n}>{x.n}</option>
            ))}
          </select>
        </label>
      )}
      {c ? (
        <div className="panel">
          <strong>
            {c.monthlyUnknown ? "От " : ""}
            {rub(c.monthly)} в месяц
          </strong>
          <p>Доли · {c.shares.map(rub).join(" / ")}</p>
          <p>
            Въезд · {c.entryUnknown ? "от " : ""}
            {rub(c.entry)}
            <br />
            {c.initial.map(rub).join(" / ")}
          </p>
          <small>
            Первый месяц включён.{" "}
            {c.entryUnknown && "Есть неизвестные расходы. "}
            {c.fit}{" "}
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
          </small>
        </div>
      ) : (
        <strong>Недостаточно мест</strong>
      )}
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>Условия и фото</summary>
        <p>
          Обновлено {new Date(l.updated).toLocaleDateString("ru")} · этаж{" "}
          {d.floor || "?"} из {d.floors || "?"} · санузел{" "}
          {d.bath || "не указан"}
        </p>
        <p>
          {Object.entries(equipment)
            .map(([k, label]) => label + " — " + (d[k] || "уточнить"))
            .join(" · ")}
        </p>
        <p>Гости · {d.guestPolicy || "уточнить"}</p>
        {prices.data && (
          <p>
            История публикаций ·{" "}
            {prices.data
              .map(
                (x) =>
                  new Date(x.created).toLocaleDateString("ru") +
                  " — " +
                  x.rent +
                  " ₽",
              )
              .join(" / ")}
          </p>
        )}
        {stats.data && (
          <p>
            Просмотры {stats.data.views || 0} · посетители {stats.data.visitors}{" "}
            · сохранения {stats.data.saves} · заявки {stats.data.applications} ·
            назначено {stats.data.confirmed} · завершено {stats.data.finished}
          </p>
        )}
        {stats.error?.message || prices.error?.message}
        <p>{d.description}</p>
        <p>
          {l.city} · {d.location} {d.area && d.area + " м²"}
        </p>
        <p>
          Мебель — {d.furniture}, животные — {d.pet}, курение — {d.smoke},
          группа — {d.sharing}
        </p>
        <p>
          КУ · {d.utilities} {d.utilities === "Отдельно" && d.utility + " ₽"}
          <br />
          Залог ·{" "}
          {d.deposit === "" || d.deposit == null
            ? "уточнить"
            : d.deposit + " ₽"}
          <br />
          Комиссия · {d.fee}{" "}
          {d.fee === "Процент"
            ? d.amount + "% аренды"
            : d.fee === "Сумма"
              ? d.amount + " ₽"
              : ""}
          <br />
          Прочее · {d.regular} ₽ ежемесячно, {d.once} ₽ разово
        </p>
        <p>{d.contact}</p>
        {l.photos.map((p: string) => (
          <a
            key={p}
            target="_blank"
            rel="noopener"
            href={"/api/v1/media?id=" + p}
          >
            <img alt={l.title} src={"/api/v1/media?id=" + p} />
          </a>
        ))}
      </details>
      {scope === "listings" ? (
        <>
          <a className="btn" href={"/listings?id=" + id}>
            Изменить
          </a>
          <Act path="listings/copy" data={{ id }}>
            В копию черновика
          </Act>
          <div className="row">
            {[
              ...(l.state === "Опубликовано"
                ? ["Продлить"]
                : l.state === "На проверке"
                  ? []
                  : ["На проверке"]),
              ...(l.state !== "Пауза" ? ["Пауза"] : []),
              ...(l.state !== "Архив" ? ["Архив"] : []),
            ].map((action) => (
              <Act key={action} path="listings/action" data={{ id, action }}>
                {action === "На проверке" ? "На модерацию" : action}
              </Act>
            ))}
          </div>
        </>
      ) : scope === "admin" ? (
        ["Опубликовано", "На проверке"].includes(l.state) && (
          <Form
            path="admin/listings"
            title="Применить решение"
            extra={{ id, revision: l.revision }}
            fields={[
              [
                "action",
                "Решение",
                l.state === "Опубликовано"
                  ? ["Снято"]
                  : ["Опубликовано", "Отклонено"],
              ],
              ["reason", "Основание", "text"],
            ]}
          />
        )
      ) : me ? (
        <>
          {scope !== "saved" && (
            <Act path="saved/add" data={{ id }}>
              В избранное
            </Act>
          )}
          {!group && team.data?.id && (
            <Act path="saved/add" data={{ id, group: true }}>
              В список группы
            </Act>
          )}
          {!l.mine && (
            <>
              <Apply l={l} group={group} />
              <Report kind="Объявление" target={id} />
            </>
          )}
        </>
      ) : (
        <a href="/login">Войти для заявки</a>
      )}
    </>
  );
}
const linkFields: Field[] = [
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
        render={(s) =>
          compact ? (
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
                      [
                        "choice",
                        "Голос",
                        ["За", "Против", "Обсудить", "Снять"],
                      ],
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
          )
        }
      />
    </>
  );
}
export function Housing({ path, me, params, refData }: Data) {
  const detail = params.get("id");
  useEffect(() => {
    if (me?.id && path === "housing" && detail)
      void api("listings/view", { id: detail }).catch(() => undefined);
  }, [path, detail, me?.id]);
  const edit = useData<Data[]>(
    path === "listings" && params.has("id")
      ? "my/listings?id=" + params.get("id")
      : "",
  );
  return (
    <>
      <nav>
        <a href="/housing">Каталог</a>
        {me && (
          <>
            <a href="/saved">Избранное и ссылки</a>
            <a href="/listings">Мои объявления</a>
            <a href="/listings?new=1">+ Разместить</a>
          </>
        )}
      </nav>
      {path === "listings" && !params.size && <ImportPanel />}
      {path === "listings" ? (
        params.has("new") ? (
          <Editor refData={refData} />
        ) : params.has("id") ? (
          edit.data?.[0] ? (
            <Editor refData={refData} l={edit.data[0]} />
          ) : edit.isPending ? (
            "Загрузка…"
          ) : (
            "Недоступно"
          )
        ) : (
          <List
            path="my/listings"
            render={(l) => <Listing l={l} scope={path} me={me} />}
          />
        )
      ) : path === "saved" ? (
        <>
          <details>
            <summary>Добавить внешнюю ссылку</summary>
            <Form
              path="bookmarks"
              title="Сохранить ссылку"
              fields={linkFields}
            />
          </details>
          <Saved me={me} />
        </>
      ) : (
        <>
          <h1>Жильё</h1>
          {me && (
            <details>
              <summary>Недавно просмотренные</summary>
              <List
                path="listings/recent"
                render={(x) => (
                  <a href={"/housing?id=" + x.id}>
                    {x.title} · {x.rent} ₽
                  </a>
                )}
              />
            </details>
          )}
          {me && <Searches params={params} />}
          <Filters
            params={params}
            fields={[
              ["q", "Название", "text"],
              ["city", "Город", refData.cities.map((c: Data) => c.id)],
              ["district", "Район", refData.cities[0].districts],
              ["kind", "Тип", kinds],
              ["min", "Цена от", "number"],
              ["max", "До", "number"],
              ["metro", "Метро", "text"],
              ["surface", "Площадь от, м²", "number"],
              ["months", "Срок до, мес.", "number"],
              ["rooms", "Комнат", "number"],
              ["n", "Вместимость", ["1", "2", "3"]],
              ["date", "Свободно к", "date"],
              ["pet", "Можно животных", yes],
              ["smoke", "Можно курить", yes],
              ["sharing", "Совместная аренда", sharing],
              ["areaMax", "Площадь до, м²", "number"],
              [
                "monthly",
                "Полная стоимость до, ₽ (только известные КУ)",
                "number",
              ],
              ["withPhoto", "Только с фото", ["Да"]],
              ["equipment", "Оснащение", Object.keys(equipment)],
              [
                "sort",
                "Сортировка",
                ["Дешевле", "Дороже", "Свежие", "Полная стоимость"],
              ],
              ...(me ? [["group", "Для группы", ["Да"]] as Field] : []),
            ]}
          />
          <List
            path={"listings?" + params}
            render={(l) => (
              <Listing l={l} me={me} group={params.has("group")} />
            )}
          />
        </>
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
function Searches({ params }: { params: URLSearchParams }) {
  return (
    <details>
      <summary>Сохранённые поиски</summary>
      <div className="stack">
        {!params.has("group") && !params.has("id") && (
          <Form
            fields={[["name", "Название текущего поиска", "text"]]}
            path="searches"
            extra={{ filters: Object.fromEntries(params) }}
            title="Сохранить поиск"
          />
        )}
        <List
          path="searches"
          render={(s) => (
            <>
              <a href={"/housing?" + new URLSearchParams(s.filters)}>
                {s.name} →
              </a>
              <Act
                path="searches/toggle"
                data={{ id: s.id, name: s.name, enabled: !s.enabled }}
              >
                {s.enabled ? "Приостановить" : "Возобновить"}
              </Act>
              <Act path="searches/remove" data={{ id: s.id }}>
                Удалить поиск
              </Act>
            </>
          )}
        />
      </div>
    </details>
  );
}

import { csvTemplate } from "../../../packages/contracts/import";
import { api, flash } from "./ui";
function ImportPanel() {
  const [csv, select] = useState(""),
    [reports, set] = useState<Data[]>([]),
    [busy, wait] = useState(false);
  const run = async (apply: boolean) => {
    wait(true);
    try {
      const r = await api("listings/import", { csv, apply, rights: true });
      set(r.reports);
      if (apply) location.assign("/listings");
    } catch (e) {
      flash(String(e));
    } finally {
      wait(false);
    }
  };
  return (
    <details>
      <summary>Импорт собственных объявлений CSV</summary>
      <details>
        <summary>История импортов</summary>
        <List
          path="imports"
          render={(r) => (
            <>
              <strong>{new Date(r.created).toLocaleString("ru")}</strong>
              {r.reports.map((x: Data) => (
                <p key={x.line}>
                  {x.title} · {x.status}
                </p>
              ))}
            </>
          )}
        />
      </details>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(false);
        }}
      >
        <a
          href={
            "data:text/csv;charset=utf-8," + encodeURIComponent(csvTemplate)
          }
          download="roommate.csv"
        >
          Скачать шаблон
        </a>
        <small>
          UTF-8 · разделитель ; · до 50 строк и 200 КБ. Повторный sourceId
          заменяет условия и фото ранее загруженного объявления и останавливает
          его заявки. Все изменения проходят модерацию.
        </small>
        <input
          aria-label="CSV"
          type="file"
          accept=".csv"
          required
          disabled={busy}
          onChange={async (e) => {
            set([]);
            select("");
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 200000) return flash("До 200 КБ");
            select(await f.text());
          }}
        />
        <label>
          <input
            required
            type="checkbox"
            disabled={busy}
            onChange={() => set([])}
          />{" "}
          Подтверждаю права на публикацию и разрешение на подселение
        </label>
        <button disabled={busy || !csv}>Проверить без записи</button>
        {reports.map((r) => (
          <p key={r.line}>
            Строка {r.line} · {r.source} · {r.title} · {r.error || r.status}
          </p>
        ))}
        {reports.length > 0 && reports.every((r) => !r.error) && (
          <button
            disabled={busy}
            type="button"
            onClick={() => {
              if (confirm("Применить изменения и отправить на модерацию?"))
                run(true);
            }}
          >
            Импортировать
          </button>
        )}
      </form>
    </details>
  );
}
