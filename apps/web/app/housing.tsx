import { Saved, linkFields } from "./saved";
import { equipment } from "../../../packages/contracts";
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { Data, Field, Fields, Form, Act, List, useAction, useData } from "./ui";
import { Filters } from "./people";
import { Upload } from "./identity";
import { Listing } from "./listing";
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
