import { useState } from "react";
import { useAction, useData, Data, Act } from "./ui";
import { money } from "./workspace";
import { departureTasks } from "../../../packages/contracts/ledger";
import { pages, Download } from "./reports";
export function Settlement({ t, me, enabled }: Data) {
  const [uid, choose] = useState(me.id),
    [open, show] = useState(false),
    [page, set] = useState(0),
    send = useAction();
  const q = useData(
    open ? "settlement?period=" + t.id + "&page=" + page : "",
    true,
  );
  const s = q.data,
    b = s?.bond,
    name = (p: string) => t.members.find((m: Data) => m.id === p)?.name,
    total = (a: number[]) => a.reduce((x, y) => x + y, 0),
    i = s?.people.indexOf(uid),
    ready = b && b.confirmed.length === s.people.length,
    x = s?.summary.find((x: Data) => x.uid === uid),
    d = s?.details.find((x: Data) => x.uid === uid);
  const rows =
    s && x && d
      ? [
          ["Период", t.id],
          ["Участник", name(uid)],
          [
            "Расходы группы",
            money(s.summary.reduce((a: number, r: Data) => a + r.paid, 0)),
          ],
          ["Доля", money(x.share)],
          ["Оплачено", money(x.paid)],
          ["Возмещено другим", money(d.sent)],
          ["Получено", money(d.received)],
          ["Ждёт подтверждения от других", money(d.outgoing)],
          ["Ждёт подтверждения от участника", money(d.incoming)],
          [x.net < 0 ? "Вернуть" : "К получению", money(Math.abs(x.net))],
          ["Споры", d.disputed],
          ["Открытые задачи", d.unfinished],
          ["Плановые сроки", d.planned],
          ...(b
            ? [
                ["Вклад", money(b.contributions[i])],
                ["Подтверждён", b.confirmed.includes(uid) ? "Да" : "Нет"],
                ["Возврат", money(b.sums[i]?.refunded ?? 0)],
                ["Удержано", money(b.sums[i]?.withheld ?? 0)],
                ["Остаток залога", money(b.remaining[i])],
              ]
            : []),
        ]
      : [];
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Залог и выезд</summary>
      <p>
        Данные внесены участниками. Залог учитывается отдельно. Отчёт и выход из
        группы не закрывают долг. Денежных операций нет.
      </p>
      {q.error?.message}
      {s && (
        <>
          <label>
            Расчёт при выезде
            <select value={uid} onChange={(e) => choose(e.target.value)}>
              {s.people.map((p: string) => (
                <option value={p} key={p}>
                  {name(p)}
                </option>
              ))}
            </select>
          </label>
          {rows.slice(2).map(([k, v]) => (
            <div key={k}>
              {k} · {v}
            </div>
          ))}
          <Download title="Итоги при выезде" rows={rows} />
          <details>
            <summary>Вещи, покупки и обязанности</summary>
            {s.handover.slice(0, 30).map((w: Data, j: number) => (
              <p key={j}>
                {w.kind} · {w.title} · {name(w.owner) ?? "Без ответственного"} ·{" "}
                {w.state}
              </p>
            ))}
            {!s.handover.length && <p>Записей нет</p>}
            {s.handover.length > 30 && (
              <p>
                Первые 30 записей. Остальные доступны в соответствующих
                разделах.
              </p>
            )}
          </details>
          {uid === me.id && (
            <fieldset>
              <legend>Мой список перед выездом</legend>
              {departureTasks.map((task) => (
                <label key={task}>
                  <input
                    type="checkbox"
                    checked={s.checklist.includes(task)}
                    onChange={(e) =>
                      send("settlement/check", {
                        period: t.id,
                        task,
                        done: e.target.checked,
                      })
                    }
                  />
                  {task}
                </label>
              ))}
            </fieldset>
          )}
          {!b && !t.ended && enabled && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                send("bond", {
                  period: t.id,
                  contributions: Object.fromEntries(
                    s.people.map((p: string) => [
                      p,
                      Math.round(Number(f.get(p)) * 100),
                    ]),
                  ),
                });
              }}
            >
              {s.people.map((p: string) => (
                <label key={p}>
                  Взнос · {name(p)}, ₽
                  <input type="number" step=".01" min="0" name={p} required />
                </label>
              ))}
              <button>Предложить залог</button>
            </form>
          )}
          {b && (
            <>
              <h3>
                Залог · {money(total(b.contributions))} ·{" "}
                {!ready
                  ? "Сбор подтверждений"
                  : total(b.remaining)
                    ? "Осталось " + money(total(b.remaining))
                    : "Закрыт"}
              </h3>
              {s.people.map((p: string, j: number) => (
                <p key={p}>
                  {name(p)} · {money(b.contributions[j])} ·{" "}
                  {b.confirmed.includes(p) ? "Подтверждено" : "Ожидается"}
                </p>
              ))}
              {enabled && !ready && (
                <>
                  {!b.confirmed.includes(me.id) && (
                    <Act
                      path="bond/action"
                      data={{ id: b.id, action: "Внесено" }}
                      confirmText="Подтвердить свой фактический взнос?"
                    >
                      Подтвердить взнос
                    </Act>
                  )}
                  <Act
                    path="bond/action"
                    data={{ id: b.id, action: "Отменить" }}
                    confirmText="Отозвать предложение для всего состава?"
                  >
                    Отменить предложение
                  </Act>
                </>
              )}
              {enabled &&
                ready &&
                total(b.remaining) > 0 &&
                page === 0 &&
                s.history[0]?.state !== "Предложено" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      send("bond/action", {
                        id: b.id,
                        action: f.get("kind"),
                        amount: Math.round(Number(f.get("amount")) * 100),
                        reason: f.get("reason"),
                      });
                    }}
                  >
                    <p>
                      Сумма распределится пропорционально остаткам вкладов после
                      согласия всех. Предложение считается вашим голосом.
                    </p>
                    <select name="kind" aria-label="Изменение залога">
                      <option>Возврат</option>
                      <option>Удержание</option>
                    </select>
                    <label>
                      Сумма, ₽
                      <input
                        type="number"
                        required
                        name="amount"
                        min=".01"
                        max={total(b.remaining) / 100}
                        step=".01"
                      />
                    </label>
                    <label>
                      Причина обязательна для удержания
                      <input name="reason" maxLength={300} />
                    </label>
                    <button>Предложить распределение</button>
                  </form>
                )}
              {s.history.map((h: Data) => (
                <article key={h.id}>
                  <strong>
                    {h.kind} · {money(total(h.shares))} · {h.state}
                  </strong>
                  <p>
                    {new Date(h.created).toLocaleDateString("ru")} ·{" "}
                    {name(h.author)} · {h.reason}
                  </p>
                  <p>
                    {s.people
                      .map(
                        (p: string, j: number) =>
                          name(p) + " " + money(h.shares[j]),
                      )
                      .join(", ")}
                  </p>
                  <p>За · {h.approved.map(name).join(", ")}</p>
                  {enabled &&
                    h.state === "Предложено" &&
                    ["Принято", "Отклонено"].map((action) =>
                      action === "Принято" &&
                      h.approved.includes(me.id) ? null : (
                        <Act
                          key={action}
                          path="bond/action"
                          data={{ id: b.id, event: h.id, action }}
                        >
                          {action === "Принято" ? "Согласовать" : "Отклонить"}
                        </Act>
                      ),
                    )}
                </article>
              ))}
              {pages(page, set, s.history.length)}
            </>
          )}
        </>
      )}
    </details>
  );
}
