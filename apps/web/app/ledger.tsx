import { Evidence } from "./evidence";
import { Routines } from "./routines";
import { useState, useRef } from "react";
import { useAction, useData, Data, Act } from "./ui";
import { money } from "./workspace";
import {
  departureTasks,
  categories,
  csvReport,
} from "../../../packages/contracts/ledger";
function pages(i: number, set: (n: number) => void, n: number) {
  return (
    <div className="row">
      {i > 0 && <button onClick={() => set(i - 1)}>Назад</button>}
      {n === 20 && <button onClick={() => set(i + 1)}>Далее</button>}
    </div>
  );
}
export function Periods({ me, g }: Data) {
  const [open, set] = useState(false),
    [page, go] = useState(0),
    [chosen, pick] = useState("");
  const q = useData<Data[]>(open ? "periods?page=" + page : "", true);
  const t = q.data?.find((x) => x.id === chosen) ?? q.data?.[0];
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>История составов и взаиморасчёты</summary>
      {q.error?.message}
      {q.data?.length === 0 && "Нет доступных периодов"}
      {q.data?.map((x) => (
        <button key={x.id} aria-pressed={x === t} onClick={() => pick(x.id)}>
          №{x.epoch} · {x.members.map((m: Data) => m.name).join(", ")} ·{" "}
          {new Date(x.started).toLocaleString("ru")} —{" "}
          {x.ended ? new Date(x.ended).toLocaleString("ru") : "сейчас"}
        </button>
      ))}
      {pages(page, go, q.data?.length || 0)}
      {t && <Period key={t.id} t={t} me={me} g={g} />}
    </details>
  );
}
function Pay({ t, x, name }: Data) {
  const send = useAction(),
    nonce = useRef("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        nonce.current ||= crypto.randomUUID();
        if (
          await send("repayment", {
            period: t.id,
            recipient: x.to,
            nonce: nonce.current,
            amount: Math.round(Number(new FormData(f).get("sum")) * 100),
          })
        ) {
          nonce.current = "";
          f.reset();
        }
      }}
    >
      <label>
        Возвращено · {name(x.to)}, ₽
        <input
          name="sum"
          type="number"
          required
          min=".01"
          max={x.amount / 100}
          step=".01"
        />
      </label>
      <button>Записать возмещение</button>
    </form>
  );
}
function Period({ t, g, me }: Data) {
  const [page, go] = useState(0),
    [i, turn] = useState(0),
    [filter, set] = useState(""),
    [archive, show] = useState(false);
  const modules = useData<Data[]>("modules", true),
    enabled = modules.data?.some((m) => m.name === "Расходы" && m.enabled);
  const ledger = useData("ledger?period=" + t.id + "&page=" + page, true);
  const journal = useData(
    "journal?period=" +
      t.id +
      "&page=" +
      i +
      (archive ? "&archive=1" : "&" + filter),
    true,
  );
  const name = (id: string) => t.members.find((m: Data) => m.id === id)?.name;
  const options = t.members.map((m: Data) => (
    <option value={m.id} key={m.id}>
      {m.name}
    </option>
  ));
  const l = ledger.data,
    j = journal.data;
  return (
    <section>
      <h2>
        {t.ended ? "Архив" : "Текущий состав"} · №{t.epoch}
      </h2>
      {modules.data
        ?.filter(
          (m) => m.enabled && ["Обязанности", "Расходы"].includes(m.name),
        )
        .map((m) => (
          <Routines key={m.name} t={t} me={me} kind={m.name} />
        ))}
      {!enabled && <p>Расходы доступны только для чтения</p>}
      {modules.data?.some((m) => m.enabled && m.name === "Бюджет") && (
        <Budget t={t} me={me} g={g} enabled={enabled} />
      )}
      <Settlement key={t.id} t={t} me={me} enabled={enabled} />
      {ledger.error?.message}
      {l && (
        <>
          <p>
            Записывайте только фактические переводы. Баланс изменится после
            подтверждения получателем. ROOMMATE не переводит деньги.
          </p>
          {l.changes.length > 0 && (
            <details>
              <summary>Почему изменился баланс</summary>
              <p>
                Спорные и отменённые расходы исключены. Подтверждённые переводы
                сохраняются. Если вы получили больше своей доли, верните разницу
                по указанному направлению и запишите возмещение.
              </p>
              {l.changes.map((r: Data, i: number) => (
                <p key={i}>
                  {new Date(r.created).toLocaleString("ru")} · {r.title} ·{" "}
                  {r.state} · {money(r.amount)}
                </p>
              ))}
            </details>
          )}
          {l.summary.map((x: Data) => (
            <p key={x.uid}>
              {name(x.uid)} ·{" "}
              {x.net < 0
                ? "вернуть"
                : x.net > 0
                  ? "к получению"
                  : "расчёт закрыт"}{" "}
              {money(Math.abs(x.net))}
              <br />
              <small>
                Оплатил {money(x.paid)} · доля {money(x.share)} · переводы за
                вычетом полученных {money(x.settled)}
              </small>
              {x.settled * x.net > 0 &&
                Math.abs(x.settled) > Math.abs(x.paid - x.share) && (
                  <strong> Проверьте обратный долг после пересчёта</strong>
                )}
            </p>
          ))}
          {l.transfers.map((x: Data) => (
            <div key={x.from + x.to}>
              {name(x.from)} → {name(x.to)} · {money(x.amount)}
              {t.members.some((m: Data) => m.id === x.to && m.unavailable) ? (
                <p>Получатель недоступен. Долг не списан.</p>
              ) : (
                enabled && me.id === x.from && <Pay t={t} x={x} name={name} />
              )}
            </div>
          ))}
          <h3>Возмещения</h3>
          {l.payments.length > 0 && (
            <Download
              title="Возмещения"
              rows={[
                ["Дата", "От", "Кому", "Копейки", "Статус"],
                ...l.payments.map((x: Data) => [
                  x.created,
                  name(x.sender),
                  name(x.recipient),
                  x.amount,
                  x.state,
                ]),
              ]}
            />
          )}
          {l.payments.map((x: Data) => (
            <article key={x.id}>
              {new Date(x.created).toLocaleString("ru")} · {name(x.sender)} →{" "}
              {name(x.recipient)} · {money(x.amount)} · {x.state}
              {enabled &&
                x.state === "Ожидает" &&
                (me.id === x.sender
                  ? ["Отменено"]
                  : me.id === x.recipient
                    ? ["Получено", "Отклонено"]
                    : []
                ).map((action) => (
                  <Act
                    key={action}
                    path="repayment/respond"
                    data={{ id: x.id, action }}
                    confirmText={"Подтвердить статус «" + action + "»?"}
                  >
                    {action}
                  </Act>
                ))}
            </article>
          ))}
          {pages(page, go, l.payments.length)}
        </>
      )}
      {t.ended && (
        <button
          onClick={() => {
            show(!archive);
            turn(0);
          }}
        >
          {archive ? "К расходам" : "Архив плана"}
        </button>
      )}
      {!archive && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const p = new URLSearchParams();
            new FormData(e.currentTarget).forEach((v, k) => {
              if (v) p.set(k, String(v));
            });
            set(p.toString());
            turn(0);
          }}
        >
          <h3>Журнал расходов</h3>
          <input
            name="q"
            placeholder="Название или описание"
            aria-label="Поиск в журнале"
          />
          <div className="row">
            <label>
              С<input type="date" name="start" />
            </label>
            <label>
              По
              <input type="date" name="end" />
            </label>
            <label>
              Категория
              <select name="category">
                <option value="">Все</option>
                {categories.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Плательщик
              <select name="owner">
                <option value="">Все</option>
                {options}
              </select>
            </label>
            <label>
              Участник
              <select name="person">
                <option value="">Все</option>
                {options}
              </select>
            </label>
            <label>
              Сортировка
              <select name="sort">
                <option>Дата</option>
                <option>Сумма</option>
              </select>
            </label>
          </div>
          <button>Применить фильтры</button>
        </form>
      )}
      {journal.error?.message}
      {j && !archive && j.rows.length > 0 && (
        <>
          <Download
            title="Журнал"
            rows={[
              [
                "Дата",
                "Название",
                "Категория",
                "Копейки",
                "Плательщик",
                "Статус",
              ],
              ...j.rows.map((x: Data) => [
                x.due,
                x.title,
                x.category,
                x.amount,
                name(x.owner),
                x.state,
              ]),
            ]}
          />
          <Download
            title="Итоги по фильтру"
            rows={[
              ["Категория", "Копейки"],
              ...j.breakdown.map((x: Data) => [x.category, x.amount]),
            ]}
          />
        </>
      )}
      {j?.breakdown.map((x: Data) => (
        <p key={x.category}>
          {x.category} · {money(x.amount)}
        </p>
      ))}
      {j?.rows.map((r: Data) => (
        <article key={r.id}>
          <strong>{r.title}</strong> · {r.due} · {r.state}
          <p>{r.body}</p>
          {archive ? (
            <>
              {r.kind}
              {t.gid === g.id &&
                r.author === me.id &&
                r.kind !== "Голосования" &&
                (["Открыто", "В работе"].includes(r.state) ||
                  (r.kind === "Правила" && r.state === "Завершено")) && (
                  <Act
                    path="carry"
                    data={{ item: r.id, period: t.id, epoch: g.epoch }}
                    confirmText="Открыть название текущей группе? Комментарии, суммы, исполнитель и решения не переносятся."
                  >
                    Перенести название в новый план
                  </Act>
                )}
            </>
          ) : (
            <>
              <Evidence
                me={me}
                receipt
                row={r}
                canEdit={
                  enabled &&
                  !t.ended &&
                  r.state !== "Отменено" &&
                  [r.author, r.owner].includes(me.id)
                }
              />
              {r.category} · {name(r.owner)} · {money(r.amount)} · {r.method}
              {r.participants.map((p: string, k: number) => (
                <p key={p}>
                  {name(p)} ·{" "}
                  {money(
                    r.shares?.[k] ??
                      Math.floor(r.amount / r.participants.length) +
                        Number(k < r.amount % r.participants.length),
                  )}
                </p>
              ))}
              {r.purchase && "Из покупки"}
            </>
          )}
        </article>
      ))}
      {pages(i, turn, j?.rows.length || 0)}
    </section>
  );
}

function Budget({ t, me, g, enabled }: Data) {
  const [month, select] = useState(new Date().toISOString().slice(0, 7)),
    send = useAction();
  const q = useData(
    month ? "budget?period=" + t.id + "&month=" + month : "",
    true,
  );
  const data = q.data;
  const actual = (key: string, category = "Все") =>
    data?.actual.reduce(
      (s: number, r: Data) =>
        s + (category === "Все" || category === r.category ? r[key] : 0),
      0,
    );
  return (
    <details>
      <summary>Бюджет на месяц</summary>
      <label>
        Месяц
        <input
          type="month"
          value={month}
          onChange={(e) => select(e.target.value)}
        />
      </label>
      {q.error?.message}
      {data && (
        <>
          <p>
            Учтено {money(actual("total"))} · моя доля {money(actual("mine"))}
          </p>
          <p>
            Ожидается по созданным срокам {money(data.planned.total)} · без
            суммы {data.planned.unknown_count}
          </p>
          {data.actual.map((r: Data) => (
            <p key={r.category}>
              {r.category} · {money(r.total)} · мои {money(r.mine)}
            </p>
          ))}
          {data.limits.map((x: Data) => {
            const group = x.scope === "group",
              used = actual(group ? "total" : "mine", x.category);
            return (
              <article key={x.scope + x.category}>
                {group ? "Группа" : "Личный"} · {x.category} · {money(x.amount)}
                <p>Осталось {money(x.amount - used)}</p>
                <progress value={Math.min(used, x.amount)} max={x.amount} />
                {used >= x.amount * 0.9 && (
                  <strong>
                    {used >= x.amount
                      ? " Лимит исчерпан"
                      : " Осталось не более 10%"}
                  </strong>
                )}
              </article>
            );
          })}
          {!t.ended && enabled && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                send("budget", {
                  period: t.id,
                  month,
                  personal: f.get("scope") === "Личный",
                  category: f.get("category"),
                  amount: Math.round(Number(f.get("amount")) * 100),
                });
              }}
            >
              <label>
                Лимит
                <select name="scope">
                  <option>Личный</option>
                  {me.id === g.leader && <option>Группа</option>}
                </select>
              </label>
              <label>
                Категория
                <select name="category">
                  <option>Все</option>
                  {categories.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Сумма, ₽ · 0 для удаления
                <input
                  name="amount"
                  type="number"
                  step=".01"
                  min="0"
                  required
                />
              </label>
              <button>Сохранить лимит</button>
            </form>
          )}
        </>
      )}
    </details>
  );
}

function Download({
  title,
  rows,
}: {
  title: string;
  rows: (string | number)[][];
}) {
  return (
    <button
      className="alt"
      onClick={() => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([csvReport(rows)], { type: "text/csv;charset=utf-8" }),
        );
        a.download = title + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }}
    >
      {title} · CSV {title.startsWith("Итоги") ? "" : "этой страницы"}
    </button>
  );
}

function Settlement({ t, me, enabled }: Data) {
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
