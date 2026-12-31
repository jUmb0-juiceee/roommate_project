import { Act, List, Data, Form } from "./ui";
import { Agenda } from "./workspace";
import { Settings } from "./settings";
export function Preferences({ me }: Data) {
  return (
    <>
      <h1>Настройки</h1>
      <Settings />
      <h2>Блокировки</h2>
      <List
        path="blocks"
        render={(x) => (
          <>
            {x.name}
            <Act path="unblock" data={{ id: x.id }}>
              Разблокировать
            </Act>
          </>
        )}
      />
      {me.role === "user" && (
        <Act
          path="deactivate"
          danger
          next="/"
          confirmText="Снять объявления, выйти из группы и отключить аккаунт? История останется."
        >
          Деактивировать аккаунт
        </Act>
      )}
      {me.role === "user" && (
        <details>
          <summary>Удалить аккаунт</summary>
          <p>
            Необратимо. Удалятся личные данные, сообщения и медиа, остановятся
            ваши заявки. История действий сторон, общие договорённости и аудит
            останутся. Для подтверждения введите УДАЛИТЬ.
          </p>
          <Form
            path="account/delete"
            next="/"
            title="Удалить навсегда"
            fields={[
              ["password", "Пароль", "password"],
              ["confirm", "Подтверждение", "text"],
            ]}
          />
        </details>
      )}
    </>
  );
}
export function Inbox({ params }: Data) {
  return (
    <>
      <h1>Уведомления</h1>
      <Agenda />
      <nav>
        <a href="/notifications">Все</a>
        {[
          "unread",
          "messages",
          "group",
          "people",
          "applications",
          "housing",
        ].map((k, i) => (
          <a key={k} href={"/notifications?category=" + k}>
            {
              ["Непрочитанные", "Чаты", "Группа", "Соседи", "Заявки", "Жильё"][
                i
              ]
            }
          </a>
        ))}
      </nav>
      <Act
        path="notifications/clear"
        confirmText="Удалить все прочитанные уведомления?"
      >
        Очистить прочитанные
      </Act>
      <Act path="notifications/read">Прочитать все</Act>
      <List
        path={"notifications?" + params}
        poll
        render={(x) => (
          <>
            <time>{new Date(x.created).toLocaleString("ru")}</time>
            <a href={x.path}>{x.body} →</a>
            {!x.seen && (
              <Act path="notifications/read" data={{ id: x.id }}>
                Прочитано
              </Act>
            )}
          </>
        )}
      />
    </>
  );
}
