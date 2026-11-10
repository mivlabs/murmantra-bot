# Деплой на Railway: runbook

Один сервис (Node: API + бот + статика `apps/web/dist`) и Postgres. Конфиг сборки и деплоя лежит в `railway.json`: сборка web и server, миграции в pre-deploy, healthcheck `/health`.

Нужно: аккаунт Railway (Hobby), репозиторий на GitHub, доступ к @BotFather, установленный Node 22 + pnpm.

## 1. Проект и Postgres
1. Railway → **New Project** → **Deploy from GitHub repo** → выбери репозиторий, ветку `main` (или ту, которую хочешь деплоить).
2. Первый деплой упадёт или будет без БД: это нормально, переменных ещё нет.
3. В проекте: **+ New** → **Database** → **Add PostgreSQL**.

## 2. Volume
В сервисе приложения: **Settings → Volumes → Add Volume**, mount path `/data`. Под него переменная `STORAGE_DIR=/data` (ниже).

## 3. Переменные окружения
Сервис приложения → **Variables**. Секреты задаются только здесь, в репо их нет.

| Переменная | Значение |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Add Reference → Postgres → `DATABASE_URL` (вида `${{Postgres.DATABASE_URL}}`) |
| `BOT_TOKEN` | токен @ezokot_bot из BotFather |
| `BOT_WEBHOOK_SECRET` | случайная строка: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` |
| `PUBLIC_URL` | https-домен сервиса, см. шаг 4 |
| `STORAGE_DIR` | `/data` |
| `ADMIN_TELEGRAM_IDS` | твой Telegram id (несколько через запятую) |
| `ANTHROPIC_API_KEY` | пока не нужен, понадобится со среза 08 |
| `LLM_FREE_DAILY_CAP_USD`, `LLM_TOTAL_DAILY_ALERT_USD` | по умолчанию 2 и 10, можно не задавать |
| `PUSH_CRON` | можно не задавать (в production пуши включены); `off` остановит утренние пуши без деплоя кода |

`PORT` Railway задаёт сам. `DEV_AUTH_USER_ID` в production задавать нельзя: сервер не стартует.

## 4. Домен
Сервис → **Settings → Networking → Generate Domain**. Скопируй `https://….up.railway.app` в `PUBLIC_URL` (без слеша в конце) и дождись редеплоя.

## 5. Проверка деплоя
```
./scripts/smoke.sh https://<твой-домен>
```
Ждём `ok: /health` и `ok: / отдаёт HTML`. Если `/health` не отвечает, смотри логи (шаг 9): чаще всего неверный `DATABASE_URL` или не прошла миграция.

## 6. Вебхук бота
Локально, из корня репо, с продовыми переменными через Railway CLI:
```
npm i -g @railway/cli
railway login
railway link          # выбери проект и сервис приложения
railway run pnpm -F server bot:setup
```
`railway run` подставляет переменные сервиса, поэтому токен руками не вводим. Ждём `Бот настроен: вебхук https://…/bot/webhook`. Скрипт ставит вебхук, список команд и кнопку меню «Открыть».

Без CLI: в локальном терминале выставь `BOT_TOKEN`, `BOT_WEBHOOK_SECRET`, `PUBLIC_URL`, `DATABASE_URL=x` и запусти `pnpm -F server bot:setup`.
Проверь: напиши боту `/start`, придёт приветствие с кнопкой.

## 7. Mini App в BotFather
В @BotFather: `/newapp` → выбери @ezokot_bot → название «Эзокот», описание, картинка 640×360 (можно временную), GIF пропусти (`/empty`) → **Web App URL**: `PUBLIC_URL` из шага 4 → **short name**: `app`.

Ссылка: `https://t.me/ezokot_bot/app`. Платежи включать не нужно, Stars работают без провайдера.

Приёмка на телефоне: открой ссылку, должно быть «Эзокот скоро», «Привет, <твоё имя>!» и строка `auth: ok, id <твой id>`. Если `auth: ошибка 401`, проверь `BOT_TOKEN` (должен быть токен именно этого бота). Если открываешь в браузере вне Telegram, имени и auth не будет, это ожидаемо.

## 8. Локальная разработка с dev-ботом
1. @BotFather → `/newbot` → `@ezokot_dev_bot`, токен в локальный `.env` как `BOT_TOKEN`.
2. Мини-приложению нужен https. Установи `cloudflared` и подними туннель на порт сервера:
   ```
   cloudflared tunnel --url http://localhost:3000
   ```
   Адрес `https://….trycloudflare.com` положи в `.env` как `PUBLIC_URL`.
3. Для dev-бота проще всего long polling: в `.env` `BOT_MODE=polling` (вебхук и туннель боту тогда не нужны, туннель только для Mini App).
4. `docker compose up -d postgres`, `pnpm -F server db:migrate`, `pnpm -F @ezokot/web-app dev` (Vite проксирует `/api` на сервер) или `pnpm -F @ezokot/web-app build` и `pnpm -F server dev`, чтобы сервер раздавал собранную статику.
5. У dev-бота в @BotFather: `/newapp` с URL туннеля. Туннель меняет адрес при перезапуске, URL придётся обновить (`/myapps` → Edit Web App URL).

Для проверки в обычном браузере без Telegram: `NODE_ENV=development` и `DEV_AUTH_USER_ID=<любой id>`.

## 9. Логи
- Railway → сервис → **Deployments** → нужный деплой → **View logs** (или вкладка Logs).
- CLI: `railway logs`.
- Логи JSON (pino), персданных в них нет, только id.

## 10. Откат
**Deployments** → выбери предыдущий успешный деплой → меню `⋯` → **Rollback** (в других версиях интерфейса: **Redeploy**). Миграции БД при откате не откатываются: схему меняем только вперёд и совместимо (старый код должен работать с новой схемой).

## 11. Бэкапы
1. Снапшоты: сервис Postgres → **Backups** → включи расписание (ежедневно). Доступность зависит от тарифа; если вкладки нет, пользуйся ручным дампом.
2. Ручной `pg_dump` (нужен клиент PostgreSQL 16 локально). В Postgres-сервисе → **Variables** возьми `DATABASE_PUBLIC_URL` (внешний адрес):
   ```
   pg_dump "<DATABASE_PUBLIC_URL>" --format=custom --no-owner -f ezokot-$(date +%F).dump
   ```
   Восстановление: `pg_restore --no-owner -d "<DATABASE_URL>" ezokot-….dump`.
   Файл содержит персданные: храни его приватно, в репо не клади.
3. Еженедельный дамп по cron в Volume появится позже (в этот срез не входит).
