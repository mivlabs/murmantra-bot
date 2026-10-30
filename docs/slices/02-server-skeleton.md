# Кусок 02: Каркас сервера и схема БД

Ветка: `slice/02-server-skeleton`. Зависит от: 01.

## Контекст
Прочитай `CLAUDE.md`, затем `docs/architecture.md` (разделы 1–3, 9, 10) и `docs/data-model.md` целиком. Монорепо и CI уже есть.

Сначала покажи план (5–10 пунктов) и начинай после подтверждения.

## Задача
1. `apps/server`: Node 22, Hono + `@hono/node-server`, запуск через `tsx` в dev, сборка `tsup` или `tsc`.
2. `src/config.ts`: все переменные из `docs/architecture.md` раздел 9, валидация zod, падение на старте при ошибке. Проверка: `DEV_AUTH_USER_ID` задан при `NODE_ENV=production` → падение.
3. `pino` логгер, request-id middleware, единый обработчик ошибок в формате `{error: {code, message}}` (класс `AppError(code, message, status)`).
4. Drizzle: `src/db/schema.ts` по `docs/data-model.md` **целиком** (все таблицы, enum `reading_kind`, индексы, частичные уникальные индексы), клиент `src/db/client.ts`, первая миграция в `src/db/migrations/`. Расширение `pg_trgm` и `pgcrypto` в миграции.
5. Скрипты `db:generate`, `db:migrate`, `dev`, `build`, `start`.
6. Роуты: `GET /health` (проверяет БД), заготовка `/api` (пустой Hono-роутер), раздача статики из `apps/web/dist` с SPA-фоллбэком на `index.html` (если папки нет, просто не раздаём).
7. Тестовая инфраструктура: хелпер, который поднимает схему в отдельной тестовой БД (`DATABASE_URL_TEST`), чистит таблицы между тестами. Используется во всех следующих кусках.
8. `railway.json` (или `Dockerfile`, выбери одно и объясни): build монорепо, pre-deploy `db:migrate`, start `apps/server`.

## Не делай
- Никакой авторизации, бота, бизнес-модулей.

## Критерии приёмки
- [ ] `pnpm -F server dev` стартует, `GET /health` → `200 {ok: true}` при живой БД и `503` при мёртвой.
- [ ] Миграция применяется на пустую БД и создаёт все таблицы из `docs/data-model.md`.
- [ ] Неверный env → понятная ошибка и выход с кодом 1.
- [ ] Интеграционный тест на `/health` работает в CI с Postgres-контейнером.

## В конце
`pnpm check` зелёный, коммиты в ветке, отчёт по формату из `CLAUDE.md`. Не пушь.
