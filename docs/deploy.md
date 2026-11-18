# Деплой на Railway: runbook

Один сервис (Node: API + бот + статика `apps/web/dist`) и Postgres. Конфиг сборки и деплоя лежит в `railway.json`: сборка web и server, миграции в pre-deploy, healthcheck `/health`.

Нужно: аккаунт Railway (Hobby), репозиторий на GitHub, доступ к @BotFather, установленный Node 22 + pnpm.

## 1. Проект и Postgres
1. Railway → **New Project** → **Deploy from GitHub repo** → выбери репозиторий, ветку `main` (или ту, которую хочешь деплоить).
2. Первый деплой упадёт или будет без БД: это нормально, переменных ещё нет.
3. В проекте: **+ New** → **Database** → **Add PostgreSQL**.

### Монорепо: один сервис, а не два
Railway видит pnpm-workspace и сам создаёт по сервису на пакет (`server` и `@ezokot/web-app`). Нужен только один:
1. Сервис `@ezokot/web-app` удали (Settings → Delete Service). Фронт собирает и раздаёт сервис приложения.
2. В оставшемся сервисе → **Settings**:
   - **Root Directory**: `/` (корень репо, не `apps/server`);
   - **Watch Paths**: удали автоматическое `/apps/server/**`, иначе правки фронта и `packages/` не вызовут редеплой.
3. Railway может не подхватить `railway.json` и оставить свои команды (`pnpm --filter server build/start`, без pre-deploy и healthcheck). Проверь в Settings и при необходимости впиши руками:
   - **Custom Build Command**: `pnpm install --frozen-lockfile && pnpm -F @ezokot/web-app build && pnpm -F server build`
   - **Custom Start Command**: `node apps/server/dist/index.js`
   - **Pre-deploy step**: `node apps/server/dist/db/migrate.js`
   - **Healthcheck Path**: `/health`
   - **Serverless**: выключен (бот на вебхуке должен быть всегда доступен).

## 2. Volume
На канвасе проекта: правый клик по сервису приложения → **Attach volume** (или Cmd+K → `volume`), mount path `/data`. В Settings пункта Volumes в новом интерфейсе нет. Под него переменная `STORAGE_DIR=/data` (ниже).

## 3. Переменные окружения
Сервис приложения → **Variables**. Секреты задаются только здесь, в репо их нет.

| Переменная | Значение |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Add Reference → Postgres → `DATABASE_URL` (вида `${{Postgres.DATABASE_URL}}`) |
| `BOT_TOKEN` | токен @murmantra_bot из BotFather |
| `BOT_WEBHOOK_SECRET` | случайная строка: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` |
| `PUBLIC_URL` | https-домен сервиса, см. шаг 4. Обязательно со схемой `https://` и без слеша в конце: голый домен роняет миграции с `Invalid URL`. Без него сервер не стартует |
| `STORAGE_DIR` | `/data` |
| `ADMIN_TELEGRAM_IDS` | твой Telegram id (несколько через запятую) |
| `ANTHROPIC_API_KEY` | ключ Anthropic API. Обязателен: без него вопросы отвечают 503, а платные расклады возвращают кредит |
| `LLM_FREE_DAILY_CAP_USD`, `LLM_TOTAL_DAILY_ALERT_USD` | по умолчанию 2 и 10, можно не задавать |
| `MINI_APP_LINK` | `https://t.me/murmantra_bot/app`. Обязательно: дефолт в коде ведёт на старое имя `ezokot_bot`, и без переменной приглашения и подарки уйдут не туда |
| `PUSH_CRON` | можно не задавать (в production пуши включены); `off` остановит утренние пуши без деплоя кода |

`PORT` Railway задаёт сам. `DEV_AUTH_USER_ID` в production задавать нельзя: сервер не стартует.

## 4. Домен
Сервис → **Settings → Networking → Generate Domain**. Домен делаем **до** первого деплоя: без `PUBLIC_URL` сервер в production не стартует.

- **Порт домена** должен совпадать с портом, который слушает сервер. Railway задаёт `PORT` сам (обычно `8080`, видно в логе `server started … port: 8080`). Если домен смотрит на другой порт, `/health` внутри проходит, а снаружи 502, и Telegram пишет в `getWebhookInfo` `Wrong response from the webhook: 502 Bad Gateway`. Чинится карандашом у домена в Networking, редеплой не нужен.
- Railway копирует домен без схемы. В `PUBLIC_URL` клади `https://….up.railway.app` (с `https://`, без слеша в конце).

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

Без CLI: сложи продовые `BOT_TOKEN` и `BOT_WEBHOOK_SECRET` в локальный файл вне git (например, `.env.railway`, добавь его в `.git/info/exclude`) и запусти:
```
env $(xargs < .env.railway) PUBLIC_URL=https://<твой-домен> pnpm -F server bot:setup
```
Переменные из окружения перекрывают локальный `.env`, так что вебхук встанет на боевого бота, а не на dev-бота.
Если бот не отвечает: `curl -s "https://api.telegram.org/bot<BOT_TOKEN>/getWebhookInfo"`, причина в `last_error_message`.
Проверь: напиши боту `/start`, придёт приветствие с кнопкой.

## 7. Mini App в BotFather
В @BotFather: `/newapp` → выбери @murmantra_bot → название «Мурмантра», описание, картинка 640×360 (можно временную), GIF пропусти (`/empty`) → **Web App URL**: `PUBLIC_URL` из шага 4 → **short name**: `app`.

Ссылка: `https://t.me/murmantra_bot/app`. Платежи включать не нужно, Stars работают без провайдера.

Приёмка на телефоне: открой ссылку, должна открыться обложка календаря «Мурмантра». Оторви листок, подпиши календарь, задай вопрос одной картой, купи расклад за звёзды и верни их себе командой `/refund`, отправь карточку в сторис. Если вместо обложки ошибка входа, проверь `BOT_TOKEN`: подпись initData считается по нему.

## 8. Локальная разработка с dev-ботом
Боевой бот локально не запускаем: только отдельный dev-бот.

1. @BotFather → `/newbot` → `@ezokot_dev_bot`. Его токен в локальный `.env` как `BOT_TOKEN`.
2. В `.env`: `NODE_ENV=development`, `BOT_MODE=polling`. Бот сам забирает апдейты через `getUpdates`, вебхук и туннель ему не нужны. При старте grammY снимает вебхук dev-бота, если он был. `pnpm -F server bot:setup` локально не запускай: он ставит вебхук.
3. `docker compose up -d postgres`, `pnpm -F server db:migrate`, `pnpm -F server dev` (сервер на `PORT`, по умолчанию 3000). Можно писать боту `/start`.

На этом шаге `PUBLIC_URL` ещё `http://localhost:3000`. Telegram принимает кнопки Mini App только с https, поэтому бот отвечает **без кнопки «Открыть»** и при старте один раз пишет в лог warn `PUBLIC_URL не https`. Это нормально. Чтобы открыть Mini App из Telegram, нужен https-туннель.

### Mini App через туннель
Туннель нужен на тот порт, который отдаёт фронт:

| Как запущен фронт | Порт для туннеля |
|---|---|
| `pnpm -F @ezokot/web-app dev`: Vite с hot reload, проксирует `/api` и `/share` на сервер | **5173** (порт Vite по умолчанию) |
| `pnpm -F @ezokot/web-app build`, статику раздаёт сам сервер | **3000** (`PORT` сервера) |

Сервер (`pnpm -F server dev`) нужен в обоих случаях.

1. Поставь `cloudflared` (`brew install cloudflared`) и подними туннель, например для Vite:
   ```
   cloudflared tunnel --url http://localhost:5173
   ```
2. Адрес `https://….trycloudflare.com` положи в `.env` как `PUBLIC_URL` (без слеша в конце) и перезапусти сервер. Кнопки «Открыть» в сообщениях бота появятся, по этому же адресу строятся ссылки на картинки шеринга.
3. У dev-бота в @BotFather: `/newapp` с тем же URL, short name, например, `app`. Ссылку `https://t.me/ezokot_dev_bot/app` положи в `MINI_APP_LINK`, иначе приглашения поведут в боевого бота.
4. Быстрый туннель меняет адрес при каждом перезапуске. Тогда обнови `PUBLIC_URL` и URL в BotFather (`/myapps` → Edit Web App URL).

Для проверки в обычном браузере без Telegram: `NODE_ENV=development` и `DEV_AUTH_USER_ID=<любой id>`.

Если бот не отвечает, смотри в логе `bot handler failed`: там `method`, `errorCode` и `description` из ответа Telegram.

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
