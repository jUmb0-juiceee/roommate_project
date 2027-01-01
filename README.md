# ROOMMATE

## v0.7 · локальная инженерная альфа

[Отчёт о масштабировании](SCALABILITY_REPORT.md) · [Стенд с двумя API](docs/engineering/scalability-v07.md) · [Проверки](docs/engineering/testing-v07.md) · [Журнал](docs/v07-progress.md)

Для обновления с v0.6 сохранить .env и тома, создать [резервную копию](docs/engineering/recovery-v07.md), выполнить `docker compose build api` и `docker compose up -d --wait`. API применит 027. Адрес http://127.0.0.1:3000. Seed только при первой установке демо. Для прямого запуска выполнить pnpm migrate перед pnpm dev. Дополнительный стенд запускается отдельно. Никогда не направлять нагрузочный тест на обычную базу.

## История v0.6

[Архитектура](ARCHITECTURE.md) · [Руководство разработчика](CONTRIBUTING.md) · [Ход проверки](docs/v06-progress.md) · [Замеры](docs/engineering/performance-v06.md) · [Резервирование](docs/engineering/recovery.md)

Схема v0.5 совместима, новых миграций нет. Обновлены подбор, доставка обновлений чата и диагностика API. Существующий .env не перезаписывать, копировать пример только при первом запуске. Для повторного запуска собранного демо достаточно `docker compose up -d --wait`.

### Функции v0.5

[Девять маршрутов](USER_JOURNEYS.md) · [Продуктовая карта](PRODUCT_REVIEW_MAP.md) · [Проверки и пробелы](docs/v05-progress.md) · [Техническая очередь](TECHNICAL_BACKLOG.md) · [Интерфейс](DESIGN_REVIEW_MAP.md)

В этой версии можно сравнить вручную добавленную квартиру с каталогом, пригласить знакомого, подготовить замену жильца и сверить личные расчёты при выезде. Возвраты, удержания и переводы отражают записи участников. ROOMMATE не проводит платежи. Обновление поверх v0.4 требует миграций 020–026. При повторном запуске сохраните существующий .env и тома.

ROOMMATE помогает найти соседей по бытовым предпочтениям, собрать группу и выбрать жильё с учётом бюджета каждого участника. В группе можно сравнить квартиры, согласовать заявку и договориться с автором объявления о просмотре.

В монорепозитории находятся веб-клиент на Next.js в `apps/web`, API на NestJS в `apps/api` и миграции PostgreSQL в `prisma/migrations`.

Локальная демонстрация совместной аренды, 18+. Не публикуйте порты в сети. Требования в ROOMMATE_SPEC.md, ход проверки в IMPLEMENTATION_STATUS.md, аккаунты и порядок действий в [DEMO.md](DEMO.md).

## Docker Desktop с Linux containers

В PowerShell из корня проекта при свободных 3000 и 55432

```powershell
Copy-Item .env.example .env
docker compose build api
docker compose up -d --wait
docker compose exec -T api pnpm seed
```

Первую команду выполняйте только если .env ещё нет. API применяет миграции при старте. Откройте [ROOMMATE](http://127.0.0.1:3000), [Swagger](http://127.0.0.1:3000/api/docs) или [готовность](http://127.0.0.1:3000/api/v1/health/ready). Используйте именно 127.0.0.1 для проверки Origin. Остановка через `docker compose stop` сохраняет данные. Образы собираются из одного Dockerfile. Данные в томах pg и media. Для разработки без демо задайте DEMO_MODE=false на отдельной чистой БД и пропустите seed. Флаг не стирает уже созданные учётные записи.

## Node.js 22 и pnpm 10.28.2

С тем же .env и остановленными контейнерами web и api

```powershell
docker compose up -d postgres
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm migrate
pnpm seed
pnpm dev
```

Web на том же URL, Nest на 127.0.0.1:4000. Изменения API требуют перезапуска. В режиме Node каталог media находится в корне, отдельно от Docker. Остановка Ctrl+C.

## Проверки

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Для интеграционных и браузерных тестов освободите порты 3000 и 4000, используйте отдельную базу. В Windows тесты используют установленный Edge, в Linux нужен Chromium Playwright. Создание базы требуется один раз.

```powershell
docker compose exec -T postgres createdb -U room room_test
$env:DATABASE_URL='postgresql://room:localdemo@127.0.0.1:55432/room_test'
$env:APP_ENV='test'
$env:DEMO_MODE='false'
pnpm migrate
pnpm start
```

Во втором терминале задайте тот же DATABASE_URL и выполните `pnpm e2e`. Фикстуры создают отдельные учётные записи и не используют seed. Закройте тестовые терминалы перед обычным запуском. Автоматизация в .github/workflows/check.yml.

## Данные

Сделайте копию перед изменением данных, остановив web и api. Пример для локального PostgreSQL, имя новой базы восстановления должно быть свободно.

```powershell
docker compose exec -T postgres pg_dump -U room -Fc -f /tmp/demo.dump room_demo
docker compose cp postgres:/tmp/demo.dump ./demo.dump
docker compose cp ./demo.dump postgres:/tmp/demo.dump
docker compose exec -T postgres createdb -U room room_restore_check
docker compose exec -T postgres pg_restore -U room -d room_restore_check /tmp/demo.dump
```

Отдельно копируйте media вместе с дампом. В Docker используйте `docker compose cp api:/app/media ./media-backup`. Восстанавливайте на новом томе с владельцем node, проверяйте чтение до переключения. Разрушительный сброс только чистого демо описан в prisma/reset-demo.ts. Сценарий требует явного флага, откажется при посторонних аккаунтах и не удаляет файлы медиа. Для обычного запуска он не нужен.

[Архитектура и P2](docs/architecture.md) · [Риски и доступ](docs/security.md)

## Дополнительные сценарии

В избранном и общем списке выберите до трёх активных объектов для сравнения. В каталоге можно сохранить обычные фильтры, при следующей подходящей публикации появится уведомление. В группе доступны распределение месячных расходов и черновик договорённостей. Просмотр с подтверждениями экспортируется в календарь. Настройки доступны из профиля и обзора. Там находятся управление сеансами, пароль, типы уведомлений, локальная обратная связь, деактивация и удаление. Вложения чата требуют подписи. Аналитика и ответы пользователям доступны администратору.

Снимки браузерного теста — [375 px](docs/home-375.png) и [1440 px](docs/home-1440.png).

После установки исходного демо с доступными входящими интересами можно выполнить `node tests/demo-smoke.mjs` на хосте с установленными зависимостями и браузером. Проверка открывает десять аккаунтов через обычную форму входа и завершает сеансы. Это отдельная проверка от изолированных тестов room_test.

## Версия 0.2

[Изменения и ограничения по блокам](CHANGELOG.md) · [Нагрузочные замеры](docs/performance.md) · [Импорт и эксплуатация](docs/operations.md).

При обновлении локальной установки сохраните БД и media. Оставьте существующий .env. Пересоберите общий образ командой `docker compose build api`, затем выполните `docker compose up -d --wait`. API применяет миграции при старте. Для проверки демо после seed запустите `node tests/demo-smoke.mjs` на хосте с зависимостями и браузером Playwright. Скрипт обновляет снимки v03 и v04 в docs/screens.

## Версия 0.3

[Каталог функций и ограничений](FEATURES.md) · [Маршруты проверки](DEMO.md) · [Вопросы владельцу](FUNCTIONAL_REVIEW.md)

Для обновления с 0.2 сохраните резервную копию PostgreSQL и media, оставьте существующий .env и тома. Запустите `docker compose build api` и `docker compose up -d --wait`. API применит 008–013. Только для локальной room_demo выполните `docker compose exec -T api pnpm seed`. Повторный запуск не сбрасывает изменённые данные. Для проверки демо на хосте выполните `node tests/demo-smoke.mjs`.

Для разработки без Docker после обновления кода и установки зависимостей выполните `pnpm migrate` перед `pnpm dev`. Модули знакомства и плана включаются в управлении. Отключение сохраняет данные.

## Альфа v0.4

Начните с [сценариев v0.4](DEMO.md#проверка-v04), [карты ревизии](PRODUCT_REVIEW_MAP.md) и [статуса блоков](docs/v04-progress.md). Описания маршрутов, таблиц и ограничений в [FEATURES.md](FEATURES.md). Вопросы по временным решениям в [FUNCTIONAL_REVIEW.md](FUNCTIONAL_REVIEW.md).

Для обновления v0.3 предварительно сохраните резервную копию PostgreSQL и media. Оставьте существующие тома и .env. Для новой установки скопируйте .env.example в .env один раз. В корне проекта выполните

```powershell
docker compose build api
docker compose up -d --wait
docker compose exec -T api pnpm seed
```

Последняя команда только для локального демо room_demo. Она один раз добавляет учебную группу и архив, без сброса существующих сценариев. API устанавливает 014–019 при старте. Запуск после остановки — `docker compose up -d --wait`. Переход на [локальный сайт](http://127.0.0.1:3000). Для запуска вне Docker по-прежнему нужны Node 22, pnpm 10.28.2, PostgreSQL, `pnpm migrate` и `pnpm dev`. Публичный доступ не предусмотрен.

## Проверка v0.8

Локальный запуск с настроенным .env через `docker compose up -d --build --wait`. Отдельная команда `docker compose exec -T api pnpm seed` устанавливает демо при DEMO_MODE=true. Вход на http://127.0.0.1:3000/login. [Тесты](docs/engineering/testing-v08.md), [покрытие](docs/engineering/coverage-v08.md), [права](docs/engineering/security-audit-v08.md), [аналитика](docs/analytics/ARCHITECTURE.md), [мониторинг](docs/engineering/monitoring-v08.md).

## Product Lab v0.9

[Product Lab](PRODUCT_LAB.md) запускается отдельно командой `pnpm lab:up`. Для повторного входа выполните `pnpm lab:open`. [Пошаговое руководство владельца](docs/product-review/OWNER_GUIDE.md).
