# Локальная диагностика

Приложение может работать без мониторинга. Поднять [нагрузочный стенд](scalability-v07.md), затем в PowerShell из корня:

```powershell
$env:GRAFANA_PASSWORD=[guid]::NewGuid().ToString('N')
docker compose -f compose.scale.yaml -f compose.monitor.yaml up -d prometheus grafana
docker compose -f compose.scale.yaml -f compose.monitor.yaml exec -T prometheus promtool check config /etc/prometheus/prometheus.yml
```

Grafana на http://127.0.0.1:13087/d/roommate, пользователь admin, пароль из переменной при первой инициализации тома. Сохраните его в локальном менеджере паролей. Prometheus на http://127.0.0.1:19087/targets. Через 20 секунд проверить up для api-a, api-b и worker. Внешние уведомления не настроены. Внутренние метрики доступны контейнерам сети. Не открывать порты наружу. Хранение Prometheus 24 часа.

Проверены promtool, четыре правила, источник Grafana, загрузка 10 панелей через API и запросы PromQL. Панели отражают RSS, p95, 5xx, поиск, запросы Prisma, 429, SSE, задания, медиа-запросы и сигналы. При отсутствии события серия может отсутствовать. Метки ограничены именем сервиса, семейством маршрута и статусом. Нативного экспортёра PostgreSQL, метрик объёма хранилища и отдельной панели доставки аналитики пока нет. Счётчики аналитики доступны администратору в API.

```powershell
docker compose -f compose.scale.yaml -f compose.monitor.yaml stop
```
