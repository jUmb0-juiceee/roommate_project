# Воспроизведение v0.8

Node 22 и pnpm 10.28.2. На демо не запускать Playwright. Выбрать свободный порт 3000 для тестового Next.js, штатный тест привязан к нему. Создать отдельную базу room_test один раз в локальном PostgreSQL. В PowerShell из корня:

```powershell
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm lint
pnpm typecheck
node scripts/audit.mjs
pnpm test
pnpm coverage
$env:APP_ENV='test'
$env:DATABASE_URL='postgresql://room:localdemo@127.0.0.1:55432/room_test'
$env:ORIGIN='http://127.0.0.1:3000'
$env:DEMO_MODE='false'
$env:PRODUCT_ANALYTICS='true'
pnpm migrate
pnpm build
pnpm start
```

Во второй консоли с теми же переменными запустить pnpm e2e. Для проверки выключенного сбора перезапустить оба процесса с PRODUCT_ANALYTICS=false и выполнить pnpm e2e tests/analytics.spec.ts. На Windows используется Edge, в Linux нужен pnpm exec playwright install --with-deps chromium.

18 исходных unit, 58 новых доменных, 22 аналитических, 5 сессионных и 41 проверка границ в boundaries.test.ts. Всего 144. Набор seed 818 использует в том числе частичные и нестандартные значения. Дополнительный seed 704 генерирует 5000 пар полных анкет с complete.parse. Ещё 2000 вариантов расчётов проверяются погашением предложенных переводов. Это итерации внутри тестов. Из 42 Playwright пять новых интеграционных, включая два в contracts.spec.ts. Проверки схем есть также в engineering и analytics. Учитывать пересечение. Отдельно node tests/demo-smoke.mjs на локальном demo. Не использовать реальные адреса. Раскладка проверяется на 320, 375, 390, 768, 1024, 1440 и 1920 px.

Первый локальный запуск 41/42. Периодический worker успел захватить advisory lock перед тестом. Подготовка ждёт освобождения, после захвата конкурирующее maintain() обязано вернуть false. Три повтора прошли. На 8c5474b GitHub Actions подтвердил 42/42. Испытания гонок включают отмену возврата, взаимный интерес, конкурентные приглашения, пересечение просмотров и повтор сообщения. Эти проверки не доказывают отсутствие иных гонок.
