import { Act, Form } from "./ui";
export function Report({
  kind,
  target,
}: {
  kind: string;
  target: string | number;
}) {
  return (
    <details>
      <summary>Пожаловаться</summary>
      <Form
        path="reports"
        title="Отправить жалобу"
        extra={{ kind, target }}
        fields={[
          [
            "reason",
            "Причина",
            ["Спам", "Мошенничество", "Поведение", "Недостоверность", "Другое"],
          ],
          ["comment", "Комментарий", "textarea", true],
        ]}
      />
    </details>
  );
}
export function Block({ id }: { id: string }) {
  return (
    <Act
      danger
      path="block"
      data={{ id }}
      confirmText="Контакт прекратится. Если вы в одной группе, вы выйдете из неё. Продолжить?"
    >
      Заблокировать
    </Act>
  );
}
