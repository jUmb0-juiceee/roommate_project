export const origin = "http://127.0.0.1:3099";
export function settings(e: NodeJS.ProcessEnv) {
  if (
    e.APP_ENV !== "development" ||
    e.PRODUCT_LAB !== "roommate-lab" ||
    !e.DATABASE_URL?.match(
      /^postgresql:\/\/lab_control:[a-f0-9]{64}@db:5432\/room_lab$/,
    ) ||
    !e.LAB_KEY?.match(/^[a-f0-9]{64}$/) ||
    !e.LAB_RUNTIME?.match(/^[a-f0-9]{64}$/)
  )
    throw Error("Invalid lab environment");
  return {
    key: e.LAB_KEY,
    base: e.DATABASE_URL.slice(0, -8),
    runtime: e.LAB_RUNTIME,
  };
}
export const scenarios = [
  [
    "start",
    "Регистрация и анкета",
    "register",
    "ira",
    "Создайте нового пользователя или откройте анкету Ирины.",
  ],
  [
    "match",
    "Входящий интерес",
    "people?scope=in",
    "anna max ira",
    "Максим уже выбрал Анну. Ответьте на интерес.",
  ],
  [
    "chat",
    "Первый диалог",
    "messages?id=aaaa0000-0000-4000-8000-000000000330",
    "intro intro2",
    "Откройте сообщение о режиме дня, ответьте и проверьте историю.",
  ],
  [
    "pair",
    "Поиск третьего соседа",
    "group",
    "pair pair2 anna",
    "Два участника дали согласие на поиск третьего.",
  ],
  [
    "rent",
    "Публикация и поиск",
    "housing",
    "anna owner",
    "Сравните доступные объявления и кабинет автора.",
  ],
  [
    "external",
    "Внешний вариант",
    "saved",
    "anna pair",
    "Изучите личную ссылку и групповой вариант с расходами.",
  ],
  [
    "visit",
    "Заявка на просмотр",
    "applications",
    "team team2 owner",
    "Заявка группы отправлена. Владелец может начать обсуждение.",
  ],
  [
    "move",
    "План переезда",
    "group",
    "pair pair2",
    "Откройте задачу «Заказать машину» и план переезда.",
  ],
  [
    "home",
    "Совместный быт и долг",
    "group",
    "home home2",
    "Есть расход «Интернет» на 950 ₽. Сверьте доли и предложите погашение.",
  ],
  [
    "period",
    "Замена и старый долг",
    "group",
    "former flat flat2 flat3",
    "Бывший участник видит старый период и частичное погашение за свет.",
  ],
  [
    "deposit",
    "Возврат залога",
    "group",
    "flat flat2 flat3",
    "Внесено 30 000 ₽, согласован возврат 3 000 ₽.",
  ],
  [
    "routine",
    "Регулярные платежи",
    "group",
    "flat flat2 flat3",
    "Сравните шаблон интернета с фактическим расходом.",
  ],
  [
    "support",
    "Поддержка и управление",
    "admin",
    "admin moderator former",
    "В поддержке есть вопрос бывшего участника о прошлых периодах.",
  ],
  [
    "privacy",
    "Анкета на паузе",
    "profile",
    "owner anna",
    "Анкета автора приостановлена. Проверьте доступность и возобновление.",
  ],
] as const;
export type Scenario = (typeof scenarios)[number][0];
export function scenario(id: string) {
  const found = scenarios.find((row) => row[0] === id);
  if (!found) throw Error("Unknown scenario");
  return found;
}
export function actor(id: string, login: string) {
  const [, , path, users] = scenario(id);
  if (!users.split(" ").includes(login)) throw Error("Unknown actor");
  return {
    login,
    path:
      id === "start"
        ? "register"
        : login === "owner" && id === "rent"
          ? "listings"
          : login === "former" && id === "support"
            ? "blocks"
            : login === "max"
              ? "people"
              : login === "ira"
                ? "profile"
                : path,
    role: ["moderator", "admin"].includes(login) ? login : "user",
  };
}
