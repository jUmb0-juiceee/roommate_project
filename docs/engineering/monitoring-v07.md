# Диагностика

В штатном запуске работают health/live, health/ready и GET /api/v1/admin/metrics для администратора. X-Request-ID связывает ответ и запись http. X-Roommate-Instance обозначает процесс. Поддерживается фильтрация журналов `docker compose -f compose.scale.yaml logs --tail 30 worker`. Прокси не записывает access log.

На изолированном стенде INTERNAL_METRICS=true включает /metrics на внутреннем 9090 API и worker, без публикации порта. Пример чтения из контейнера

```sh
docker compose -f compose.scale.yaml exec -T worker node -e "fetch('http://127.0.0.1:9090/metrics').then(r=>r.text()).then(console.log)"
```

Счётчики сбрасываются при рестарте. Наблюдать roommate_requests_total по коду, roommate_http_duration_seconds по семейству путей, roommate_cpu_seconds_total, rss_bytes и heap_bytes с префиксом roommate_, задержку цикла событий, активность SSE, количество обращений SQL и завершение заданий. Для внутреннего сборщика использовать api-a:9090, api-b:9090 и worker:9090 в закрытой сети Compose. Пример расчёта p95 при достаточно большом числе запросов

```promql
histogram_quantile(0.95,sum by (le,family)(rate(roommate_http_duration_seconds_bucket[5m])))
```

Проверять доступность БД при росте 503 и отказах readiness. Если worker не обновляет roommate_last_success_timestamp_seconds более трёх минут при ожидаемом минутном цикле, проверить jobs_failed_total, блокировки и журнал maintenance_failed. Успешный healthcheck worker проверяет доступность экспортёра, успешность задания проверяется отдельно. 429 требует проверки IP доверенного прокси и политики лимитов. При росте sse_failures_total сверить БД и буферизацию прокси. Проверено чтение метрик трёх процессов. Внешний сборщик, Grafana и автоматические оповещения не запускались.
