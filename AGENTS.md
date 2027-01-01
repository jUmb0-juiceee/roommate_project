Node 22, pnpm 10.28.2. pnpm migrate, pnpm dev, pnpm typecheck, pnpm test, pnpm build.
Требования в ROOMMATE_SPEC.md. Данные только в PostgreSQL, медиа на диске. Запросы через параметризованный Prisma SQL. В каждом обработчике проверять права на конкретную запись и текущее членство. Демо только по отдельной команде. Никаких запросов к внешним объявлениям. Не публиковать.

Перед сменой правил закрепить наблюдаемое поведение тестом. Проверять утрату доступа и повтор запроса. Для Playwright только room_test, для scripts/bench.ts только room_load06. Не включать содержимое сообщений, токены и query string в журналы. Перед изменениями границ свериться с ARCHITECTURE.md и выполнить node scripts/audit.mjs.

Для стенда v0.7 использовать compose.scale.yaml, room_load06 на 55437 и gateway на 3087. Остановки только внутри отдельного проекта roommate-scale. Перед сменой весов совместимости перепроверить budgetWindow и сравнить с tests/reference. Базовые команды и ограничения в docs/engineering/scalability-v07.md.

Для событий v0.8 использовать только каталог packages/contracts/analytics.ts и track внутри транзакции. Не передавать пользовательские данные. Проверять повтор, откат и opt-out. Профиль мониторинга запускать вместе с compose.scale.yaml только на loopback.

## Product Lab v0.9

Использовать отдельный проект roommate-lab и порт 3099. Не передавать .local-backups/lab.keys, не логировать ссылку входа. Для сценариев использовать только lab/config.ts. Реестр проверять node lab/registry-check.mjs live на локальном демо. [Границы](docs/product-review/SECURITY.md).
