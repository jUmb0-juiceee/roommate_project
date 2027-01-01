export const modules = [
  "Аккаунт",
  "Подбор соседей",
  "Общение",
  "Группа",
  "Жильё",
  "Заявки",
  "Совместный быт",
  "Финансы",
  "Контроль и помощь",
  "Аналитика",
];
export const features =
  `auth|0|Регистрация и вход|Создайте аккаунт, затем выйдите и войдите повторно. Требуется подтверждение совершеннолетия и условий.|start|register|identity|identity|account session|auth/register auth/login auth/logout auth/me session reference|auth|user_registered
security|0|Сессии и пароль|Изучите список входов. Можно отозвать другую сессию своего аккаунта. Смена пароля завершает остальные входы.|sessions|blocks|settings|settings|session|auth/password sessions sessions/revoke|settings
profile|0|Анкета и пауза|Черновик можно сохранить частично. Для активации проверяются обязательные поля, сроки и бюджет.|privacy|profile|identity|identity|account|profile|people|profile_completed
preferences|0|Привычки и приватность|Измените важность привычки. Скрытый уровень общения исключён из оценки.|match|profile|identity|matching|account|profile|expansion
media|0|Фото и вложения|Проверьте загрузку и доступ по назначению файла. Для приватного вложения требуется право читать связанные данные.|chat|messages|messages|media|asset|media media/upload media/link|beta
notices|0|Уведомления|Отметьте запись прочитанной. Отключение категории влияет на будущие уведомления.|match|notifications|people|notices|notice|overview notifications notifications/read notifications/clear preferences|settings
account|0|Данные аккаунта|Проверьте историю действий. Удаление требует пароль и подтверждение. Используйте только копию.|sessions|blocks|settings|admin|activity account|account/delete activity|settings
people|1|Поиск соседей|Подбор активных анкет с фильтрами и ограничениями совместимости. Проверьте пагинацию и приватные поля.|match|people|people|discovery|account candidate|people|pagination
matching|1|Совместимость соседей|Сравните оценку и причины исключения. Несовместимость по строгим ограничениям исключает результат до ранжирования.|match|people|people|matching|account|people|engineering
filters|1|Поисковые оповещения|Сохраните поиск. Пауза анкеты ограничивает оповещения о новых кандидатах.|match|people|people|people|candidate candidate_hit|people/searches people/save|beta
interest|1|Входящие и исходящие интересы|Ответьте Максиму. При взаимном интересе создаётся общий диалог. Повтор лайка не создаёт вторую пару.|match|people?scope=in|people|people|interest chat|interests matches/end|people|interest_sent mutual_match_created
blocks|1|Блокировки|Проверьте прекращение доступа к диалогу после блокировки. Не путайте пропуск с блокировкой.|chat|blocks|preferences|people|blocked|blocks block unblock|people
intro|2|Знакомство и встреча|Сравните ответы до и после взаимного раскрытия, предложите встречу. Это договорённость двух пользователей.|chat|messages|intro|social|introduction meeting|intro meeting meeting/calendar|expansion
chat|2|Переписка|Ответьте на сообщение, отредактируйте свой текст, проверьте закладку и поиск. Повтор nonce не дублирует запись.|chat|messages|messages|conversations|message chat reader reaction|messages messages/send messages/stream messages/read messages/change messages/find messages/mark conversations conversations/options draft|beta|message_sent
group|3|Создание группы|Создайте группу из свободного аккаунта. Действующее членство ограничивает повторное вступление.|match|group|groups|groups|team member|groups groups/transfer groups/archive|group|group_created
invite|3|Приглашения и ссылки|Лидер одобряет запрос, кандидат подтверждает вступление. Одноразовую ссылку можно отозвать.|invite|group|joining|joining|invite join_link|groups/invite groups/respond join/link join/revoke join/claim|completion|group_member_joined
third|3|Поиск третьего|Нужны согласия пары и совместимость с каждым. Общие обязательные ограничения проверяются для тройки.|pair|group|groups|group-policy|team member|groups/recruit groups/review|beta
limits|3|Общий бюджет и район|Проверьте согласие участников с ограничениями. Смена состава требует повторного согласования.|pair|group|groups|groups|team|groups/limits groups/agree|group
replace|3|Выезд и замена|Назначьте дату выезда и обсудите вакансию. Автоматического вступления нового жильца нет.|period|group|joining|joining|vacancy applicant member|groups/departure groups/leave vacancies vacancies/team vacancies/action|completion
catalog|4|Каталог и фильтры|Найдите опубликованное жильё. Проверьте доступность, вместимость, стоимость месяца и въезда.|rent|housing|housing|catalog|listing published_price|listings listings/view listings/prices listings/recent|housing
owner|4|Объявления автора|Изучите черновик, проверку и публикацию. Изменение условий влияет на актуальность заявок.|rent|listings|listing|listing-write|listing listing_view|my/listings listings listings/action listings/stats|housing
import|4|Импорт и копирование|Сначала проверьте CSV. Подтверждение и повторная отправка должны учитывать права автора.|rent|listings|housing|listing-import|listing_import import_log|listings/import listings/copy imports|beta
search|4|Сохранённые поиски|Сохраните условия и проверьте уведомления о публикации. Групповой поиск зависит от текущего состава.|pair|housing|housing|watch|watch search|searches searches/remove searches/toggle watches watches/action|search
external|4|Внешние карточки|Заполните условия вручную. Неизвестные затраты делают сумму нижней границей. Сайт объявления не опрашивается.|external|saved|saved|external|saved|bookmarks saved/label|forms
saved|4|Избранное и обсуждение|Добавьте личный вариант в группу. Приватная заметка не переносится автоматически.|external|saved|saved|shortlist|saved discussion vote|saved saved/add saved/remove discussion vote|search
compare|4|Сравнение и доли|Сравните несколько вариантов и согласуйте распределение. Изменение состава или ревизии делает старый план неприменимым.|external|saved|saved|shares|comparison allocation|compare comparisons comparisons/remove allocation allocation/approve allocation/revoke|search
track|4|Трекер вариантов|Назначьте срок и запишите результат контакта вручную. Отправки внешнему арендодателю нет.|external|saved|tracker|shortlist|decision stage_event|decisions tracking stages|search
apply|5|Заявка на жильё|Для внутреннего объекта согласуйте заявку с участниками. Владелец получает отправленную заявку.|visit|applications|journey|journey|request request_action|applications applications/action applications/note|journey
visit|5|Время просмотра|Обсудите и подтвердите будущее время. Пересекающиеся подтверждённые слоты ограничивают выбор.|scheduled|applications|journey|viewing-policy|request visit_check|applications/action applications/check calendar|completion|viewing_scheduled
move|6|План переезда|Проверьте срок и исполнителя задачи. Планируемая стоимость не создаёт фактический долг.|move|group|workspace|workspace|work_item|workspace workspace/action plan/summary|forms
calendar|6|Календарь группы|Найдите дела по дате. Проверьте список после переноса задачи.|move|group|workspace|workspace|work_item|agenda calendar|forms
life|6|Совместное проживание|Откройте активный состав и бытовые записи. Проживание и выход требуют явных действий.|home|group|groups|groups|team member|groups/living|group
tasks|6|Обязанности и покупки|Проверьте задачи, покупки, инвентарь и ответственного. Изменения отражаются в журнале группы.|home|group|workspace|workspace|work_item work_log|workspace workspace/action journal|expansion
votes|6|Правила и голосования|Голоса скрыты до завершения опроса. Для принятия правила необходимо согласие группы.|move|group|workspace|settings|agreement ballot|agreement agreement/approve workspace/action|expansion
expenses|7|Расходы и доли|Распределите сумму между участниками. Плательщик и получатели долей задаются отдельно, расчёт ведётся в копейках.|home|group|ledger|workspace|work_item|workspace ledger budget|expansion
routines|7|Регулярные платежи|Сверьте шаблон и факт платежа. План не меняет баланс до записи расхода.|routine|group|routines|routines|routine occurrence|routines routines/pause routines/revise occurrences occurrence|completion
periods|7|Периоды состава|Сравните доступ бывшего и нового участника. Исторический период хранит состав на момент операций.|period|group|ledger|periods|tenure member|periods carry|completion
debt|7|Задолженности и возвраты|Отметьте передачу средств после реального расчёта. Баланс учитывает подтверждение получателя. Здесь платежей нет.|period|group|ledger|ledger|repayment tenure|balance repayment repayment/respond ledger|forms|repayment_confirmed
bond|7|Залог и удержание|Изучите взносы и согласованный возврат. Залог ведётся отдельно от бытового баланса.|deposit|group|settlement|settlement|bond bond_event|bond bond/action|completion
exit|7|Расчёт при выезде|Сопоставьте обязательства периода и список дел. Проверьте архив от лица выехавшего участника.|period|group|settlement|settlement|departure_check tenure|settlement settlement/check|forms
help|8|Обращения поддержки|Проверьте вопрос бывшего участника и ответы поддержки. У пользователя доступна только своя переписка.|support|blocks|settings|settings|feedback ticket_reply|feedback feedback/add feedback/close admin/feedback|settings
reports|8|Жалобы и назначение|Проверьте жалобу и доступные действия сотрудника. Контекст жалобы зависит от объекта и роли.|complaint|admin|admin|admin|report|reports admin/reports admin/assign|permissions
moderation|8|Модерация жилья|Сопоставьте заявленные условия и статус проверки. Действия ограничены ролью сотрудника.|support|admin|admin|catalog|listing audit|admin/listings|housing
admin|8|Пользователи и аудит|Разберите доступ модератора и администратора. Блокировка аккаунта влияет на существующие сессии.|support|admin|admin|admin|account audit|admin/users deactivate admin/overview admin/audit|permissions
flags|8|Управление модулями|Сопоставьте включённые модули и доступность функций. Изменения действуют на весь текущий сценарий.|support|admin|admin|social|module|modules admin/modules|permissions
analytics|9|Воронка и активность|Сравните последовательную воронку, историю команд и возвраты. Это разные определения активности.|support|admin|admin|analytics|product_event activity milestone|admin/product-funnel admin/analytics admin/stages admin/retention admin/metrics privacy/analytics|analytics`
    .split("\n")
    .map((row) => {
      const [
        id,
        i,
        title,
        rule,
        demo,
        path,
        ui,
        api,
        tables,
        endpoints,
        test,
        events = "",
      ] = row.split("|");
      const role = ["owner", "import"].includes(id)
        ? "Автор"
        : id === "moderation" || id === "reports"
          ? "Модератор"
          : path === "admin"
            ? "Администратор"
            : id === "auth" || id === "catalog"
              ? "Гость"
              : id === "replace" ||
                  id === "periods" ||
                  id === "debt" ||
                  id === "exit"
                ? "Участник периода"
                : Number(i) === 6 || Number(i) === 7
                  ? "Член группы"
                  : "Пользователь";
      return {
        id,
        module: modules[i],
        title,
        rule,
        demo,
        path,
        role,
        tables,
        api: endpoints.split(" "),
        files: ["apps/web/app/" + ui + ".tsx", "apps/api/" + api + ".ts"],
        test: "tests/" + test + ".spec.ts",
        events: events.split(" ").filter(Boolean),
      };
    });
export const journeys =
  `Первый визит|auth catalog profile|Без входа можно смотреть жильё. Для личных действий понадобится аккаунт.
Регистрация и анкета|auth profile preferences|Можно оставить черновик или активировать заполненную анкету.
Найти соседа|profile people matching filters interest|Если подходящих анкет нет, пересмотрите условия и сохраните поиск.
От интереса до встречи|interest chat intro blocks|При отсутствии взаимности чат не откроется. Блокировка прекращает доступ.
Собрать группу|group invite limits third|Для третьего участника нужны согласия. Можно остаться вдвоём.
Выбрать жильё|catalog saved compare external track|Личные сравнения и ручные ссылки доступны отдельно от заявки.
Подать заявку|catalog apply|Группа собирает согласия. Устаревшие условия требуют проверки.
Согласовать просмотр|apply visit|Автор предлагает время. Возможен перенос или отказ.
Начать проживание|move life votes|Переезд и бытовые правила можно изучать независимо.
Разделить расходы|expenses routines debt|Проверьте равные доли и отдельно запись фактического погашения.
Распределить дела|tasks calendar votes|Дело можно перенести. Опрос не заменяет единогласного согласия с правилом.
Найти замену|replace invite periods|Вакансия не включает кандидата в состав автоматически.
Завершить проживание|periods bond debt exit|Сравните вклад в залог и исторический долг.
Разместить объявление|owner import moderation|Автор может начать с формы или импорта, проверка доступна сотруднику.
Разобрать обращение|help reports admin flags analytics|Права сотрудника зависят от роли, доступ к отчётам ограничен.`
    .split("\n")
    .map((row, i) => {
      const [title, steps, branch] = row.split("|");
      return {
        id: String.fromCharCode(65 + i),
        title,
        steps: steps.split(" "),
        branch,
      };
    });
export const linked = (id) => journeys.filter((j) => j.steps.includes(id));
export const byId = (id) => features.find((f) => f.id === id);
export function brief(rows) {
  return rows
    .map((r) => {
      const f = byId(r.feature),
        unknown = "Требует уточнения";
      const lines = [
        ["Модуль", f?.module],
        ["Функция", f?.title ?? r.feature],
        ["Версия", r.version],
        ["Текущее поведение", r.actual || f?.rule],
        ["Замечание владельца", r.body],
        ["Запрошенное изменение / решение", r.decision],
        ["Статус", r.status],
        ["Приоритет", r.priority],
        ["Контекст", r.subject],
        ["Обоснование", r.reason],
        ["Альтернативы", r.options],
        ["Последствия", r.impact],
        [
          "Сценарии",
          [r.journey, ...linked(r.feature).map((j) => j.title)]
            .filter(Boolean)
            .join(", "),
        ],
        ["Экран", r.page || f?.path],
        ["Правило", r.rule || f?.rule],
        ["Файлы", f?.files.join(", ")],
        ["API", f?.api.join(", ")],
        ["Таблицы", f?.tables],
        ["Связанные проверки", f?.test],
        [
          "Аналитика",
          [r.event, ...(f?.events ?? [])].filter(Boolean).join(", "),
        ],
        [
          "Зависимости",
          r.dependencies ||
            [...new Set(linked(r.feature).flatMap((j) => j.steps))]
              .filter((k) => k !== r.feature)
              .join(", "),
        ],
        ["Задача", r.task],
        ["Приёмка", r.acceptance],
        [
          "Данные",
          "Сохранить пользовательские данные и историю ревизии. Проверить права и повтор операции.",
        ],
        [
          "Ограничения",
          "Не менять несогласованные правила и не публиковать приложение.",
        ],
        ["Открытые вопросы", r.status === "Открыто" ? r.title : unknown],
      ];
      return (
        "# " +
        r.title +
        "\n\n" +
        lines.map(([k, v]) => "## " + k + "\n" + (v || unknown)).join("\n\n")
      );
    })
    .join("\n\n---\n\n");
}
