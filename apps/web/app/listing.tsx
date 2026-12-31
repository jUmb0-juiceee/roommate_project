import { equipment } from "../../../packages/contracts";
import { useState } from "react";
import { Data, Form, Act, useData } from "./ui";
import { Report } from "./contact";
import { Apply } from "./journey";
export const rub = (v: number) => (v / 100).toLocaleString("ru") + " ₽";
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
