# Состояние до v0.6

main 4e8149ed5d8a16c5404579e535a21952d561bb66, без локальных правок. 49 коммитов, 151 файл, 26 миграций. Node 22.24.0, pnpm 10.28.2, Windows, Docker Desktop. Демо содержит 40 аккаунтов, 30 объектов, 0 записей asset. Снимок pg_dump custom восстановлен в room_restore06. Для нагрузки создана room_load06, для чистого развёртывания room_clean06. Playwright использует только room_test.

Локально pnpm lint, typecheck, test (14), build, migrate и Playwright (31 из 31, 1,9 минуты) успешны. Дополнительно до изменения приложений прошли два сценария engineering и 15 unit, включая 500 детерминированных расчётов. Для шума при прочих равных итог 97,5 округляется до 98. Исправлено изначальное ожидание теста.

По scripts/audit.mjs в apps и packages 47 TS/TSX, 11 914 строк, 12 узлов AnyKeyword, 4 широких Record, 20 as, 0 отключений проверок, 13 именованных компонентов от 150 строк. Крупнейшие серверные файлы catalog 776, people 571, journey 441, groups 407, ledger 370. Клиент housing 1130, people 843, ledger 765. Функции People 379, Saved 363, Period 298, Thread 281. Цикл people → groups → people. Измеритель считает статические импорты, кроме import type, не анализирует динамическую загрузку.
