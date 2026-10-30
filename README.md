# Эзокот

Telegram Mini App [@ezokot_bot](https://t.me/ezokot_bot): таро, хорарная астрология, матрица судьбы. Оплата Telegram Stars.

## Запуск

```
nvm use            # Node 22
corepack enable    # или npm i -g pnpm
pnpm i
cp .env.example .env
docker compose up -d postgres
pnpm check         # typecheck + lint + test
```

Структура: `apps/server`, `apps/web`, `packages/core`, `packages/contracts`.
Документация: [docs/architecture.md](docs/architecture.md), [docs/business-processes.md](docs/business-processes.md), [docs/data-model.md](docs/data-model.md). Правила для сессий Claude Code: [CLAUDE.md](CLAUDE.md).
