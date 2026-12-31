# v0.7 · журнал продолжения

Старт 316c5c704bfd6856fefb374765d9ce3f6470c8f5. Сначала проверить git status, docker compose ps, docker compose -f compose.scale.yaml ps. Стенд использует отдельный том, room_load06 на 55437. Тесты Playwright только room_test. Демо 3000 и 55432. Новых миграций на старте нет.

- Восстановлен снимок demo, 15 таблиц и пустой том. 26 миграций на новом стенде, 10 тыс. анкет, baseline 633 мс. Далее 50 и 100 тыс., сравнение с tests/reference.
