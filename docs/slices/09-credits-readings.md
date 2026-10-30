# Кусок 09: Кредиты, вопросы, расклады и стрим

Ветка: `slice/09-credits-readings`. Зависит от: 03, 08.

## Контекст
Прочитай `CLAUDE.md`, `docs/architecture.md` разделы 3, 4, 6, `docs/business-processes.md` 0, 1, 2.1а–2.4, 2.9, `docs/data-model.md`. Это сердце продукта, работай аккуратно с транзакциями.

Сначала покажи план (5–10 пунктов) и начинай после подтверждения.

## Задача
1. `packages/core/src/catalog`: SKU из `business-processes.md` раздел 1 (без v2), цены в Stars, вид и количество кредитов, бесплатные лимиты (`daily_card` 1/сутки, `yesno` 1/сутки, `matrix_portrait` 1 навсегда, общий предохранитель 5 бесплатных генераций в сутки), соответствие `reading_kind → credit_kind`. Тесты на целостность.
2. `modules/credits`: `getBalances(db, userId)`, `grant(tx, …)`, `consume(tx, userId, creditKind, readingId)` (блокировка `select … for update` на строке users, ошибка `payment_required` при нуле), `refundForFailed(tx, readingId)`. Ledger единственный источник правды.
3. `modules/questions` + `POST /api/questions`: классификатор из куска 08 → сохраняем вопрос → ответ `{question_id, classification, options[]}`, где options это доступные продукты для вопроса (да/нет только если `is_yes_no`, `tarot5` если тема love, хорар всегда) с ценами. safety → `422 safety_refused` с текстом отказа, событие без текста вопроса.
4. `modules/readings`:
   - `createReading(db, user, {kind, question_id?, parent_id?, idempotency_key})`: проверка доступа и лимитов, источник (`free` если бесплатный лимит, иначе `credit`), списание кредита и вставка reading в одной транзакции; повтор с тем же ключом возвращает существующий reading; нет кредита → `402 {sku, invoice_url: null}` (ссылку добавит кусок 10, оставь хук).
   - расчётная часть по виду: карты из `core/tarot`, точки из `core/matrix` (сохраняем в `input`).
   - `followup`: только для `tarot3/tarot5`, `parent_id` обязателен, лимит 5 на родителя, контекст родителя идёт в промпт.
5. `modules/readings/runner.ts`: запуск генерации в фоне (не в обработчике запроса), стрим LLM → шина событий in-memory по `reading_id` → по завершении парсинг, сохранение `output`, `status=done`, расход. Ошибка → `failed` + `refundForFailed` + `notifyAdmins`. Бесплатное при исчерпанном потолке → фоллбэк, `is_fallback=true`.
6. `GET /api/readings/:id/stream` (SSE через `hono/streaming`): сначала событие `cards`/`input` (что вытянули), затем `delta`…, затем `done` с полным `output`. Подключение к уже завершённому reading сразу отдаёт `done`. Подключение посреди генерации отдаёт уже накопленный текст и продолжает.
7. `GET /api/readings/:id`, `GET /api/readings` (история, курсорная пагинация), `GET /api/daily` (карта дня по 2.3, `local_date` в таймзоне пользователя).
8. Бесплатный портрет: `POST /api/readings {kind: matrix_portrait}` отдаёт существующий, если уже есть.
9. Cron-модуль (`node-cron` + `pg_try_advisory_lock`) и задача sweeper: зависшие `pending/generating` > 3 мин → `failed` + возврат.
10. `GET /api/me` дополняется балансами и флагами бесплатных лимитов на сегодня.

## Не делай
- Оплату и инвойсы (кусок 10), хорар (кусок 17), совместимость (кусок 19).

## Критерии приёмки
- [ ] Два параллельных `POST /readings` при балансе 1 → ровно один успех, один `402`.
- [ ] Повтор с тем же `idempotency_key` → тот же reading, баланс не меняется.
- [ ] Упавшая генерация возвращает кредит.
- [ ] Карта дня одна за локальные сутки, вторая за сутки не создаётся даже при гонке.
- [ ] SSE: клиент, подключившийся после завершения, получает `done`.

## Тесты
Интеграционные на реальном Postgres с фейковым `LlmClient`. Тест гонки через `Promise.all`.

## В конце
`pnpm check` зелёный, коммиты в ветке, отчёт по формату из `CLAUDE.md`. Не пушь.
