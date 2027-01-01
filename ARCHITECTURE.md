# ROOMMATE v0.7

Актуальные изменения [v0.7](docs/engineering/architecture-v07.md) дополняют описанные ниже границы. В обычном режиме один API, встроенные задачи и PostgreSQL. Отдельный Compose-проект использует nginx, две реплики API, worker, общую БД и том. Миграция 027 добавляет request_bucket и частичный индекс. Поиск использует доказуемую верхнюю оценку и полный перебор при неопределённости.

Пользователь ищет жильё и ведёт записи группы, автор управляет своим объявлением, сотрудники разбирают жалобы. Внешняя ссылка сохраняется вручную. Платежей и HTTP-запросов к источнику объявления нет.

## Контейнеры и границы

```mermaid
flowchart LR
  U[Участники и авторы] --> W[Next.js на 127.0.0.1:3000]
  S[Модератор и администратор] --> W
  W -->|/api/v1| A[NestJS]
  A -->|Prisma SQL| D[(PostgreSQL 17)]
  A --> M[(Том media)]
  B[Jobs внутри Nest] --> D
  B --> M
```

```mermaid
flowchart TD
  client[client и ui] --> people[people и messages]
  client --> home[housing, listing, saved]
  client --> money[ledger, settlement, reports]
  people -->|HTTP и SSE| contacts[discovery, conversations, stream]
  contacts --> rules[matching, contact, group-policy]
  groups[groups и joining] --> rules
  home --> catalog[catalog-read, listing-write, shortlist]
  home --> journey[journey и viewing-policy]
  money --> ledger[ledger и settlement]
  ledger --> hist[periods и balance]
  contacts --> db[db и routes]
  catalog --> db
  journey --> db
  groups --> db
  ledger --> db
```

Файлы клиента в apps/web/app, сервера в apps/api. Схема показывает связи по вызовам и правилам. main импортирует модули регистрации маршрутов. Доменная логика частично остаётся в обработчиках. packages/contracts содержит общие схемы, включая баланс и ошибки. Документация /api/docs доступна вне production. Уточнены ответы login, register, periods, balance, repayment, messages. Остальные ответы требуют постепенной типизации.

## Запрос и отправка сообщения

```mermaid
sequenceDiagram
  participant UI as Браузер
  participant API as main и routes
  participant PG as PostgreSQL
  UI->>API: POST messages/send с cookie
  API->>API: requestId, Origin, X-Roommate, Zod
  API->>PG: Serializable, хеш сессии, активность и доступ
  API->>PG: Проверка чата, запись и COMMIT
  API-->>UI: Результат или ошибка с requestId
  participant B as API подписчика
  B->>PG: Пакет подписок, сессии, доступ и ревизии
  B-->>UI: SSE sync или revoked
  UI->>B: При sync запрос messages с курсором
  B->>PG: Повторная проверка и страница сообщений
```

Права роли не заменяют проверку конкретного объекта. POST и запись активности используют atomic и общий контекст Prisma. При конфликте сериализации или deadlock возможен повтор. Обычные GET не имеют общей транзакции. Поток сверяет права каждые 1,2 с при активных подписках. Вкладка восстанавливает состояние чтением API, при обрыве использует опрос. Тело сообщений отсутствует в SSE.

## Расчёты и смена состава

```mermaid
flowchart LR
  A[Участник] --> B[Проверить период и участников]
  B --> C[Запись repayment]
  C --> D[Подтверждение другой стороной]
  D --> E[balance по подтверждённым операциям]
  F[Выход или замена] --> G[Завершить прежний состав]
  G --> H[История tenure и epoch]
  G --> I[Доступ текущего состава]
  H --> B
  I --> B
```

История доступна по участию в периоде. Вступление не открывает чужие периоды. Деньги целочисленные, баланс пересчитывается, записи о переводах не перемещают реальные средства.

## Масштабирование, задачи и файлы

```mermaid
flowchart TD
  A[API 1] --> P[(Общая БД и сессии)]
  B[API 2 в тесте] --> P
  A --> J[Минутный таймер Jobs]
  B --> J
  J --> L{Транзакционная блокировка}
  L -->|получена| T[Обслуживание, напоминания, сессии]
  L -->|занята| X[Пропуск цикла]
  A --> U[media/upload и sharp]
  U --> F[WebP на диске]
  F --> R[Запись asset в БД]
  R -->|откат| K[Проверить отсутствие ссылки и удалить файл]
  R -->|чтение| V[Проверка владельца или доступа к объекту]
```

В Compose один API. Для нескольких нужны общий том, маршрутизация SSE без буферизации, общий предел запросов и бюджет подключений к БД. Проверены две локальные реплики с общей БД. Ограничения 512 потоков и 5 на аккаунт действуют на процесс. Метрики GET /api/v1/admin/metrics видит администратор. Счётчики локальные и сбрасываются при рестарте. Проверки health/live и health/ready разделяют процесс и доступность БД. Нет внешней очереди, отдельного worker, Redis, S3, Prometheus и автоматического переключения узлов.

[Решения](docs/adr/README.md) · [Восстановление](docs/engineering/recovery.md) · [Измерения](docs/engineering/performance-v06.md)

[Изменения v0.8](docs/engineering/architecture-v08.md) описывают prepare, проверку сообщений и обоснование границ бюджета.

## Product Lab v0.9

[Локальный контроллер](docs/product-review/ARCHITECTURE.md) запускает штатный API с отдельной базой сценария. Модули приложения не импортируют код лаборатории.
