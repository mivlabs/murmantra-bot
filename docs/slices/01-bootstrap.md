# Кусок 01: Каркас репозитория

Ветка: `slice/01-bootstrap`. Зависит от: ничего (репо пустое, в нём лежат только `CLAUDE.md` и `docs/`).

## Контекст
Ты начинаешь репозиторий Эзокота, Telegram Mini App. Прочитай `CLAUDE.md`, затем `docs/architecture.md` разделы 1, 2, 9, 11. Документы в `docs/` уже лежат, их не переписывай.

Сначала покажи план (5–10 пунктов) и начинай после подтверждения.

## Задача
1. pnpm workspaces: `apps/server`, `apps/web`, `packages/core`, `packages/contracts`. Корневой `package.json` со скриптами `check`, `typecheck`, `lint`, `test`, `format`.
2. Общий `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, ESM, `moduleResolution: bundler`), project references или path-алиасы `@ezokot/core`, `@ezokot/contracts`.
3. ESLint (flat config, typescript-eslint, правило против `process.env` вне `apps/server/src/config.ts`) + Prettier.
4. Vitest в каждом пакете, один тривиальный тест на пакет, чтобы `pnpm test` был зелёным.
5. В пакетах-заглушках только `src/index.ts` с экспортом-пустышкой. Hono, React и прочее не ставь, это следующие куски.
6. `docker-compose.yml` с `postgres:16` (порт 5432, volume), `.env.example` со всеми переменными из `docs/architecture.md` раздел 9.
7. GitHub Actions `.github/workflows/ci.yml`: Node 22, pnpm, кэш, `pnpm check`, service-контейнер Postgres 16 (понадобится дальше).
8. `.gitignore`, `.nvmrc` (22), `README.md` (кратко: что это, как запустить, ссылка на docs).

## Не делай
- Не пиши бизнес-логику и не ставь фреймворки.
- Не меняй файлы в `docs/` и `CLAUDE.md`.

## Критерии приёмки
- [ ] `pnpm i && pnpm check` проходит с нуля на чистой машине.
- [ ] Импорт `@ezokot/core` из `apps/server` типизируется и работает в тесте.
- [ ] Линтер ругается на `process.env` в любом файле, кроме `apps/server/src/config.ts`.
- [ ] `docker compose up -d postgres` поднимает БД.

## В конце
`pnpm check` зелёный, коммиты в ветке, отчёт по формату из `CLAUDE.md`. Не пушь.
