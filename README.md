# Мурмантра

Telegram Mini App [@ezokot_bot](https://t.me/ezokot_bot): отрывной календарь с листком дня, таро, хорарная астрология, матрица судьбы. Оплата Telegram Stars. В коде пространство имён `@ezokot`.

## Запуск

```
nvm use            # Node 22
corepack enable    # или npm i -g pnpm
pnpm i
cp .env.example .env
docker compose up -d postgres
pnpm check         # typecheck + lint + test
```

Локальный запуск бота (dev-бот, `BOT_MODE=polling`, https для Mini App через `cloudflared`): [docs/deploy.md §8](docs/deploy.md#8-локальная-разработка-с-dev-ботом).

Структура: `apps/server`, `apps/web`, `packages/core`, `packages/contracts`.
Документация: [docs/architecture.md](docs/architecture.md), [docs/business-processes.md](docs/business-processes.md), [docs/data-model.md](docs/data-model.md), продуктовая логика [docs/reconcept.md](docs/reconcept.md), дизайн [docs/design/design-direction.md](docs/design/design-direction.md). Правила для сессий Claude Code: [CLAUDE.md](CLAUDE.md).
