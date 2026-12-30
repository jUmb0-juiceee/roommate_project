import { Form, List, Act, Data, useData } from "./ui";
import { LinkInvite, Replacement, Vacancies } from "./joining";
import { Watches } from "./tracker";
import { Periods } from "./ledger";
import { Workspace } from "./workspace";
import { Agreement } from "./settings";
import { Saved } from "./housing";
import { Block } from "./people";
function Summary({ g }: Data) {
  return (
    <>
      <h2>{g.budget.toLocaleString("ru")} ₽ в месяц</h2>
      <p>
        {g.city} · {g.districts.join(", ") || "Нет общих ограничений"}
        <br />
        {g.start} — {g.end} · {g.min}–{g.max} мес.
      </p>
      {g.uncertain && <p>Уточните полные расходы участников</p>}
      {g.conflict && (
        <strong>
          Условия расходятся. Обновите анкеты перед подачей заявки.
        </strong>
      )}
    </>
  );
}
export function Groups({ me }: Data) {
  const { data: g, error } = useData("groups", true);
  if (!g) return error?.message || "Загрузка…";
  if (!g.id)
    return (
      <>
        <h1>Моя группа</h1>
        {me.state === "Активна" && <Vacancies />}
        <Periods g={g} me={me} />
        {g.invites.map((i: Data) => (
          <article key={i.gid}>
            <h2>
              Приглашение · {i.members.map((m: Data) => m.name).join(", ")}
            </h2>
            <Summary g={i} />
            <time>До {new Date(i.expires).toLocaleString("ru")}</time>
            <div className="row">
              <Act path="groups/respond" data={{ id: i.gid, accept: true }}>
                Вступить
              </Act>
              <Act path="groups/respond" data={{ id: i.gid, accept: false }}>
                Отклонить
              </Act>
            </div>
          </article>
        ))}
        <p>
          Приглашайте соседей через личный чат после взаимного интереса. Создав
          группу, вы перестанете получать приглашения.
        </p>
        {me.state === "Активна" ? (
          <Act path="groups">Создать группу</Act>
        ) : (
          <a href="/profile">Активировать анкету</a>
        )}
      </>
    );
  const leader = g.leader === me.id;
  return (
    <>
      <h1>Группа · {g.members.length > 1 ? "активна" : "формируется"}</h1>
      <div className="cards">
        <article>
          <Summary g={g} />
          {g.members.length === 2 && (
            <Act
              path="groups/recruit"
              data={{ open: !g.recruiting.includes(me.id) }}
            >
              {g.recruiting.includes(me.id) ? "Закрыть" : "Разрешить"} поиск
              третьего · {g.recruiting.length}/2
            </Act>
          )}
          <details>
            <summary>Уточнить условия поиска</summary>
            <Form
              path="groups/limits"
              extra={{ revision: g.revision }}
              value={{ max: g.budget }}
              fields={[
                ["max", "Все расходы в месяц до, ₽", "number"],
                ["district", "Район из общих или любой", "text", true],
              ]}
              title="Предложить группе"
            />
          </details>
          {g.limits && (
            <>
              <p>
                До {g.limits.max} ₽ · {g.limits.district || "Все общие районы"}{" "}
                · одобрили {g.agreed.length}/{g.members.length}
              </p>
              <Act
                path="groups/agree"
                data={{
                  revision: g.revision,
                  approve: !g.agreed.includes(me.id),
                }}
              >
                {g.agreed.includes(me.id) ? "Отозвать" : "Одобрить"}
              </Act>
            </>
          )}
          <details>
            <summary>История договорённостей</summary>
            <List
              path="decisions"
              render={(x) => (
                <p>
                  Версия {x.version} · {x.approvals} подтверждений
                  <br />
                  {x.body}
                </p>
              )}
            />
          </details>
          <a className="btn" href={"/messages?id=" + g.id}>
            Общий чат
          </a>
          <a href="/applications">Заявки и просмотры →</a>
        </article>
        <article>
          <h2>Участники</h2>
          {g.members.map((m: Data) => (
            <div className="row" key={m.id}>
              {m.name} {m.id === g.leader && "· лидер"}
              {m.id !== me.id && (
                <>
                  {leader && (
                    <Act path="groups/transfer" data={{ id: m.id }}>
                      Передать роль
                    </Act>
                  )}
                  <Block id={m.id} />
                </>
              )}
            </div>
          ))}
          {leader && g.members.length < 3 && (
            <a href="/messages">Пригласить из чата →</a>
          )}
          <div className="row">
            <Act
              path="groups/leave"
              confirmText="Выйти и остановить активные заявки?"
            >
              Выйти
            </Act>
            {leader && (
              <Act
                path="groups/archive"
                danger
                confirmText="Распустить группу и остановить заявки?"
              >
                В архив
              </Act>
            )}
          </div>
        </article>
      </div>
      {leader && <LinkInvite key={g.epoch} g={g} />}
      <Replacement g={g} me={me} />
      {g.pending?.map((i: Data) => (
        <article key={i.id}>
          <h3>Кандидат · {i.name}</h3>
          <p>
            {i.scores
              .map((x: Data) => x.name + " · " + (x.score ?? "—") + "%")
              .join(" / ")}
          </p>
          <p>
            {i.ready ? "Приглашение отправлено" : "Ожидает согласия группы"}
          </p>
          {(i.via === "link" ? !i.approved.includes(me.id) : !leader) &&
            !i.ready && (
              <Act path="groups/review" data={{ id: i.id, approve: true }}>
                Согласовать приглашение
              </Act>
            )}
          <Act path="groups/review" data={{ id: i.id, approve: false }}>
            Отозвать кандидатуру
          </Act>
        </article>
      ))}
      <details>
        <summary>
          {g.living ? "Проживаем вместе" : "Ищем жильё"} · планы выезда
        </summary>
        {leader && (
          <Act path="groups/living" data={{ living: !g.living }}>
            {g.living ? "Вернуться к поиску" : "Перейти к проживанию"}
          </Act>
        )}
        <p>
          План не меняет состав автоматически. Согласуйте замену с
          собственником. При трёх участниках приглашение доступно после выхода
          одного из них.
        </p>
        {g.members.map(
          (m: Data) =>
            m.leaves_on && (
              <p key={m.id}>
                {m.name} · выезд {m.leaves_on}
              </p>
            ),
        )}
        <Form
          path="groups/departure"
          fields={[
            ["date", "Мой выезд · оставьте пустым для отмены", "date", true],
          ]}
          title="Сохранить планы"
        />
      </details>
      <Periods g={g} me={me} />
      <Workspace g={g} me={me} />
      <Agreement g={g} me={me} />
      <h2>Общий список</h2>
      <a href="/housing?group=Да">Найти жильё для группы →</a>
      <Watches g={g} leader={leader} />
      <Saved g={g} group me={me} leader={leader} />
    </>
  );
}
