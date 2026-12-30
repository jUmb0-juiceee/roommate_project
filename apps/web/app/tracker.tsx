import { useState } from "react";
import { useData, Data, Act, List, useAction } from "./ui";
const early = [
  "Сохранено",
  "Изучается",
  "Обсуждение с группой",
  "Связаться",
  "Решение",
  "Отклонено",
  "Архив",
];
export const stages = [
  ...early,
  "Связались",
  "Просмотр запланирован",
  "Посмотрели",
  "Отказ",
  "Съехались",
  "Согласование",
  "Отправлена",
  "Обсуждение",
  "Предложено время",
  "Просмотр подтверждён",
  "Заселились",
];
export function Tracker({ s, g }: Data) {
  const [open, set] = useState(false),
    q = useData<Data[]>(open ? "stages?id=" + s.id : ""),
    send = useAction();
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>
        Этап · {s.tracking} {s.deadline && " · до " + s.deadline}
      </summary>
      {s.system_stage && (
        <p>Статус обновляется по заявке. Полная история в разделе заявок.</p>
      )}
      <form
        key={s.track_version}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          send("stages", {
            id: s.id,
            version: s.track_version,
            deadline: f.get("deadline") || undefined,
            stage:
              f.get("stage") === s.tracking
                ? undefined
                : f.get("stage") || undefined,
            responsible: f.get("responsible") || undefined,
          });
        }}
      >
        {!s.system_stage && (
          <label>
            Этап поиска
            <select name="stage" defaultValue={s.tracking}>
              {(early.includes(s.tracking)
                ? early
                : [...early, s.tracking]
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        {g && (
          <label>
            Ответственный
            <select name="responsible" defaultValue={s.responsible || ""}>
              <option value="">Вся группа</option>
              {g.members.map((m: Data) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Напомнить в день срока
          <input name="deadline" type="date" defaultValue={s.deadline || ""} />
        </label>
        <button>Сохранить план поиска</button>
      </form>
      {q.error?.message}
      {q.data?.map((e, i) => (
        <p key={i}>
          {new Date(e.created).toLocaleString("ru")} · {e.name} · {e.stage}
        </p>
      ))}
    </details>
  );
}
function WatchForm({ g, x = {} }: Data) {
  const send = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget,
          d = new FormData(f);
        if (
          await send("watches", {
            id: x.id,
            version: x.version,
            epoch: g.epoch,
            title: d.get("title"),
            district: d.get("district"),
            kind: d.get("kind"),
            maximum: Number(d.get("maximum")),
          })
        )
          f.reset();
      }}
    >
      <label>
        Название поиска
        <input name="title" required defaultValue={x.title} maxLength={80} />
      </label>
      <label>
        Район города, если нужен
        <input name="district" defaultValue={x.district} />
      </label>
      <label>
        Тип жилья
        <select name="kind" defaultValue={x.kind}>
          <option value="">Все</option>
          <option>Квартира</option>
          <option>Комната</option>
          <option>Место</option>
        </select>
      </label>
      <label>
        Максимум в месяц на группу, ₽
        <input
          type="number"
          min="1"
          max="10000000"
          required
          name="maximum"
          defaultValue={x.maximum ?? g.budget}
        />
      </label>
      <button>{x.id ? "Изменить подписку" : "Подписать группу"}</button>
    </form>
  );
}
export function Watches({ g, leader }: Data) {
  const [open, set] = useState(false);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>Групповые подписки на жильё</summary>
      <p>
        Для двух или трёх соседей. Проверяем новые публикации по условиям группы
        и бюджетам при равных долях. Повторно сообщаем об изменении цены от 5%.
        Последние 20 совпадений по каждой подписке.
      </p>
      {leader && g.members.length > 1 && <WatchForm g={g} />}
      {open && (
        <List
          path="watches"
          poll
          render={(x) => (
            <>
              <h3>
                {x.stale ? "Состав изменился · создайте поиск заново" : x.title}
              </h3>
              {!x.stale && (
                <p>
                  {x.kind || "Любой тип"} · {x.district || "Все районы"} · до{" "}
                  {x.maximum} ₽ · {x.paused ? "Пауза" : "Активна"}
                </p>
              )}
              {x.hits?.map((h: Data) => (
                <p key={h.lid + h.revision}>
                  <a href={"/housing?group=Да&id=" + h.lid}>
                    {h.rent} ₽ · {new Date(h.created).toLocaleString("ru")} →
                  </a>
                </p>
              ))}
              {leader && !x.stale && (
                <details>
                  <summary>Настроить поиск</summary>
                  <WatchForm key={x.version} g={g} x={x} />
                </details>
              )}
              {leader &&
                (x.stale
                  ? ["Удалить"]
                  : [x.paused ? "Возобновить" : "Пауза", "Удалить"]
                ).map((action) => (
                  <Act
                    key={action}
                    path="watches/action"
                    data={{ id: x.id, version: x.version, action }}
                    confirmText={
                      action === "Удалить"
                        ? "Удалить поиск с историей?"
                        : undefined
                    }
                  >
                    {action}
                  </Act>
                ))}
            </>
          )}
        />
      )}
    </details>
  );
}
