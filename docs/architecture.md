# Архитектура Эзокота (@ezokot_bot)

Версия 1.0, 29.10.2026. Смежные документы: `business-processes.md` (флоу, оплата, экономика), `data-model.md` (схема БД).

## 1. Решения

| Вопрос | Решение | Почему |
|---|---|---|
| Хостинг | **Railway Hobby** (уже оплачен): один Node-сервис + Railway Postgres | Постоянный процесс: нет лимитов CPU на рендер карточек, SSE-стримы живут сколько нужно, генерация доживает до конца при закрытии вкладки, cron внутри процесса. Оценка расхода: сервис ~0.25 ГБ RAM + Postgres ~0.25 ГБ ≈ $5/мес, то есть в пределах включённых $5 usage. |
| Фронт | Статика Vite, раздаётся тем же сервисом | Один деплой, один домен, нет CORS. Если понадобится CDN, переносим `apps/web/dist` на Cloudflare Pages без изменений кода. |
| БД | Postgres на Railway, ORM **Drizzle** + SQL-миграции | Supabase не нужен: клиент в БД не ходит, авторизация своя (initData). |
| Файлы | Модуль `storage` с интерфейсом `put/get/url`, реализация на Railway Volume (`/data`) | Карточки для сторис. Интерфейс позволяет переехать на S3-бакет. |
| LLM | **Anthropic API** напрямую (сингапурская карта). Claude Haiku 5.5 для бесплатного и дешёвого, Claude Sonnet 5.5 для дорогих разборов | Цены и оценка в `business-processes.md`, раздел 3. |
| Язык | TypeScript strict везде, Node 22 LTS | |
| Монорепо | pnpm workspaces | |

## 2. Структура репозитория
```
ezokot/
├─ CLAUDE.md                  # правила для сессий Claude Code
├─ docs/
│  ├─ architecture.md         # этот файл
│  ├─ business-processes.md
│  ├─ data-model.md
│  ├─ design-direction.md     # раздел «ЗАФИКСИРОВАНО 29.10» = источник правды по дизайну
│  ├─ design/concept.html     # концепт экранов, актуальная версия (+ mascot.jpg, face.jpg)
│  ├─ design/brand/           # mascot-master.jpg, style-ref-sun-card.jpg
│  └─ slices/                 # промпты кусков (копии, для истории)
├─ apps/
│  ├─ server/                 # Hono API + grammY бот + cron + генерация
│  │  ├─ src/
│  │  │  ├─ index.ts          # точка входа: HTTP, вебхук бота, статика web, cron
│  │  │  ├─ config.ts         # env через zod
│  │  │  ├─ db/               # drizzle schema, client, migrations/
│  │  │  ├─ auth/             # initData, middleware
│  │  │  ├─ bot/              # команды, платёжные апдейты, админка
│  │  │  ├─ modules/          # users, readings, payments, credits, compat, referrals,
│  │  │  │                    # horary, daily, push, share, analytics
│  │  │  ├─ llm/              # клиент, промпты, стрим-парсер, учёт расходов, safety
│  │  │  ├─ storage/
│  │  │  └─ routes/           # HTTP-роуты, тонкие, логика в modules
│  │  └─ test/
│  └─ web/                    # Vite + React Mini App
│     └─ src/
│        ├─ app/              # роутинг, провайдеры, инициализация TG SDK
│        ├─ api/              # типизированный клиент (контракты из packages/contracts)
│        ├─ screens/          # onboarding, portrait, home, ask, tarot, horary, compat, result, paywall
│        ├─ components/       # дизайн-система: Button, GlassCard, Aura, TarotCard, ChartWheel...
│        └─ styles/           # токены из концепта
└─ packages/
   ├─ core/                   # чистые расчёты, без IO, 100% тестов
   │  ├─ tarot/               # колода, вытягивание, расклады
   │  ├─ matrix/              # матрица судьбы, совместимость
   │  ├─ astro/               # планеты (astronomy-engine), дома Региомонтана, аспекты
   │  ├─ horary/              # движок правил → свидетельства и вердикт
   │  └─ catalog/             # SKU, цены, виды кредитов, лимиты
   └─ contracts/              # zod-схемы запросов/ответов API и типы, общие для web и server
```
Правило зависимостей: `core` и `contracts` ни от чего нашего не зависят. `web` зависит от `contracts` (и от `core/catalog` для отображения цен можно, но цены всё равно приходят с сервера). `server` зависит от всех пакетов.

## 3. Компоненты рантайма (один процесс)
```
Telegram ──webhook──▶ /bot/webhook (grammY)
   │                     ├─ команды /start /stop /terms /paysupport /deleteme, админ /stats /spend /refund /grant /user
   │                     ├─ pre_checkout_query  ─▶ payments.validatePreCheckout
   │                     └─ successful_payment  ─▶ payments.fulfill (транзакция: payment + ledger)
   │
Mini App (web) ──HTTPS──▶ /api/* (Hono)
                          ├─ authMiddleware (initData HMAC) → ctx.user
                          ├─ modules/* (бизнес-логика, Drizzle)
                          ├─ llm/runner → Anthropic (stream) → readings.output, llm_spend_daily
                          └─ GET /api/readings/:id/stream (SSE) ← in-memory EventEmitter по reading_id
cron (node-cron, в том же процессе, pg_advisory_lock):
   ├─ каждые 15 мин: утренние пуши
   ├─ каждые 5 мин: sweeper зависших генераций (pending/generating > 3 мин → failed + возврат кредита)
   ├─ раз в сутки: expire orders > 24 ч
   └─ 10:00 МСК: отчёт админам за вчера (DAILY_REPORT_CRON)
```
Один инстанс. Горизонтальное масштабирование не закладываем: SSE через in-memory шину работает только при одном инстансе, это осознанное упрощение. При росте шину меняем на Postgres LISTEN/NOTIFY.

## 4. API (все под `/api`, JSON, авторизация заголовком `Authorization: tma <initData>`)

| Метод | Путь | Что делает |
|---|---|---|
| POST | `/auth` | проверка initData, upsert user, возвращает `me` |
| GET | `/me` | профиль, балансы кредитов, флаги бесплатных лимитов на сегодня, город для показа (`city`) |
| POST | `/me/onboarding` | `{display_name, birth_date, address?}` → профиль + `compat_pair_id`, если пришла по ссылке совместимости; первый онбординг выдаёт реферальную награду |
| PATCH | `/me` | `{city_id?, push_enabled?, push_hour?, tz?, address?}` (`address`: `f`, `m` или `neutral`, в каком роде писать ответы) |
| GET | `/catalog` | SKU и цены |
| POST | `/orders` | `{sku}` → `{order_id, invoice_url}` |
| GET | `/cities?q=` | поиск города, топ-10 |
| POST | `/cities/nearest {lat, lon}` | ближайший город в радиусе 200 км или `null`; координаты в теле, не в URL, не храним (клиент округляет до 0.01°) |
| POST | `/questions` | `{text}` → `{question_id, classification, options[]}` или отказ safety |
| POST | `/readings` | `{kind, question_id?, parent_id?, pair_id?, idempotency_key}` → `201 {reading}` или `402 {sku, invoice_url}`; тот же вопрос тем же способом за сутки (таро и хорар) → `200 {reading, duplicate: true}` (прошлый ответ, кредит не тратится); второй бесплатный «да/нет» за сутки → `429 limit_reached`; хорар с вердиктом `unclear` возвращает кредит (`output.refunded: true`) |
| GET | `/readings/:id` | готовый reading (доступ: владелец или участник пары) |
| GET | `/readings/:id/stream` | SSE: `cards`/`chart` → `delta`* → `done` / `error` |
| GET | `/readings?kind=&cursor=` | история |
| GET | `/daily` | карта дня (создаёт при первом запросе за сутки); старый путь, главная ходит в `/leaf` |
| GET | `/leaf` | `{today, yesterday, streak, …}`: листок сегодня и вчера (его отрывают утром); календарь и небо из `core/almanac`, карта дня и вопросы дня из БД |
| POST | `/leaf/tear` | отрывает листок: создаёт карту дня на сегодня (без LLM), пишет `leaf_torn {streak}`; повторный вызов за сутки отдаёт то же |
| GET | `/leaves?before=&limit=` | история: прошлые листки с картой и вопросами дня, курсор по дате |
| POST | `/compat/invites` | → `{code, link, share_text, prepared_message_id}` (ссылка `MINI_APP_LINK?startapp=compat_<code>`; `prepared_message_id` для `WebApp.shareMessage`, null без бота) |
| POST | `/compat/manual` | `{partner_name, partner_birth}` → `{pair_id}` (та же дата второго человека → та же пара) |
| GET | `/compat` | пары участницы (без дат рождения) |
| GET | `/compat/:pair_id` | тизер, полный разбор (если открыт любой из пары), `offer {sku, stars, has_credit}`, имя второго человека; дат рождения нет |
| GET | `/referrals` | `{link, share_text, invited, rewarded, rewards_left}` |
| POST | `/referrals/share` | → `{prepared_message_id}` для `shareMessage` (или null) |
| POST | `/share/:reading_id` | → `{image_url, text, widget_link{url,name}, prepared_message_id}`: PNG 1080×1920 (рендер при первом вызове, дальше `readings.share_image_key`), подпись к сторис, реферальная ссылка для виджета, prepared-сообщение с картинкой для `shareMessage` (или null). Только своё или reading пары; чужой 404, не готовый 409 |
| GET | `/share/:key.png` | публичная картинка (без авторизации, ключ `<reading_id>-<random>.png`, `Cache-Control: public, max-age=31536000, immutable`) |
| POST | `/events` | `{events: [{name, props, ts?}]}`, 1–20 штук → `{accepted, rejected}`: только клиентские имена из `CLIENT_EVENT_PROPS` (contracts) с верными props, остальное молча отбрасывается; онбординг не нужен; лимит 60 событий/мин на пользователя (429) |

Ошибки: `{error: {code, message}}`, коды `unauthorized`, `not_onboarded`, `payment_required`, `limit_reached`, `safety_refused`, `not_found`, `conflict`, `city_required` (409, хорар без города), `internal`. Рядом с `error` могут идти поля: у `402 payment_required` это `sku` и `invoice_url`, у `422 safety_refused` это `refusal` (текст отказа в формате ответа) и `crisis`. Схемы в `packages/contracts`.

## 5. Авторизация
- Клиент берёт `initData` из `@telegram-apps/sdk` и шлёт в каждом запросе.
- Сервер: HMAC-SHA256 по алгоритму Telegram (`secret = HMAC_SHA256("WebAppData", BOT_TOKEN)`), сравнение `timingSafeEqual`, `auth_date` не старше 24 ч. Пользователь берётся только из проверенного `user`.
- Режим разработки: `DEV_AUTH_USER_ID` в env позволяет работать в браузере без Telegram. Включается только при `NODE_ENV=development`, сервер падает на старте, если переменная задана в production.
- Админ: `users.is_admin` или ID из `ADMIN_TELEGRAM_IDS`.

## 6. LLM-слой
- `llm/client.ts`: `@anthropic-ai/sdk`, стрим через `client.messages.stream(...)`, таймаут, 1 ретрай на 429/5xx.
- `llm/products.ts`: для каждого `reading_kind` модель, effort, max_tokens, ссылка на промпт. Можно переопределить через env `LLM_MODEL_<KIND>`.
- `llm/prompts/*.ts`: системный промпт (тон «подружка, которая шарит», на «ты», запреты), 2–3 эталонных примера, шаблон входных данных. Системная часть стабильна и кэшируется (`cache_control`).
- **Формат ответа для стрима:** модель пишет размеченный текст:
  ```
  # Заголовок
  абзацы...
  ## Совет
  ...
  ## Цитата
  ≤120 символов
  ```
  Клиенту стримим дельты как есть, по завершении `llm/parse.ts` раскладывает текст в `{title, paragraphs[], advice, quote}`. Битый формат → сохраняем весь текст в `paragraphs`, цитату берём из первого предложения.
- Классификатор вопросов и safety: отдельный нестримовый вызов Haiku со структурированным выводом (`output_config.format` JSON-схема).
- `llm/spend.ts`: стоимость по `usage` и таблице цен, запись в `readings` и `llm_spend_daily`, проверка потолков перед бесплатными генерациями.
- `llm/fallback.ts`: шаблонные тексты из JSON колоды/арканов, когда бесплатный потолок исчерпан или API недоступен.

## 7. Расчёты (packages/core)
- **Таро:** `deck.ru.json` (78 карт: id, название, масть, ключевые слова, прямое/перевёрнутое значение). `draw(n, rng)` без повторов, перевёрнутая с вероятностью 0.3. RNG по умолчанию `crypto.randomInt`, в тестах детерминированный.
- **Матрица:** метод Ладини, сведение «если > 22, сумма цифр, повторять до ≤ 22» (фиксируем этот метод). Функции чистые, тесты на эталонных датах.
- **Астро:** `astronomy-engine` (MIT) для эклиптических долгот Солнца, Луны, Меркурия–Сатурна (септенер, классика хорара) и скорости (ретроградность). ASC/MC и дома Региомонтана считаем сами. Эталоны для тестов один раз генерируем скриптом на pyswisseph и кладём JSON-фикстуры в репо (Swiss Ephemeris в рантайм не попадает, AGPL не задевает).
- **Хорар:** вход `{chart, house_of_quesited}`, выход `{testimonies[], verdict: yes|no|unclear, timing?, warnings[]}`. Правила в разделе 3.1 ТЗ.
- **Каталог:** SKU, цены, вид и количество кредитов, бесплатные лимиты, подарок за знакомство и награда за приглашение. Единый источник для сервера и веба (`@ezokot/core/browser`).

## 7а. Ассеты
- **Колода:** линогравюра, рисует код (`tools/deck/render.mjs` в headless-браузере, исходники штрихов `tools/deck/lino*.js`). 22 старших аркана, рубашка, три аркана матрицы (8, 11, 22 по счёту матрицы) и штампы. Файлы `apps/web/public/assets/arcana/<cardId>.webp` и JPEG-копии для карточек сторис в `apps/server/assets/arcana/<cardId>.jpg` (resvg не читает webp), манифест `packages/core/src/tarot/art.ts` (`cardId → путь`, флаг `hasArt`). Нет файла → плейсхолдер, приложение не ломается.
- **Колода MVP: только 22 старших аркана.** В JSON лежат все 78 карт, активная колода задаётся конфигом `DECK=majors|full`, по умолчанию `majors`. Младшие включаются, когда будет их арт.
- **Шрифты:** Old Standard TT и Libre Franklin (OFL). В вебе через `@fontsource`, для карточек сторис woff-файлы в `apps/server/assets/fonts/`.
- **Альманах** (`packages/core/src/almanac`): число, день недели, фаза Луны, знак Солнца, примета дня, красные дни. Чистые функции, тесты рядом.

## 8. Оплата
Подробно в `business-processes.md` 2.5. Технически: `bot.api.createInvoiceLink(title, description, payload=order_id, "", "XTR", [{label, amount}])`. Обработчики `pre_checkout_query` и `message:successful_payment` в grammY. Начисление в одной транзакции, уникальность по `telegram_payment_charge_id`.

Тестирование оплат: отдельный dev-бот в тестовой среде Telegram (там Stars бесплатные) или реальные Stars на проде с последующим `/refund` себе.

## 9. Окружения и секреты
| Переменная | Назначение |
|---|---|
| `NODE_ENV` | development / production |
| `PUBLIC_URL` | https-адрес сервиса (Railway domain) |
| `BOT_TOKEN` | токен бота |
| `BOT_WEBHOOK_SECRET` | `secret_token` вебхука, проверяем заголовок `X-Telegram-Bot-Api-Secret-Token` |
| `DATABASE_URL` | Railway Postgres |
| `ANTHROPIC_API_KEY` | ключ API |
| `ADMIN_TELEGRAM_IDS` | через запятую |
| `LLM_FREE_DAILY_CAP_USD` | по умолчанию 2 |
| `LLM_TOTAL_DAILY_ALERT_USD` | по умолчанию 10 |
| `STORAGE_DIR` | `/data` (Railway Volume) |
| `PUSH_CRON` | `on`/`off`: cron утренних пушей (пусто: `on` только в production; без бота выключен всегда) |
| `DAILY_REPORT_CRON` | `on`/`off`: ежедневный отчёт админам в 10:00 МСК (пусто: `on` только в production; без бота выключен) |
| `DEV_AUTH_USER_ID` | только для локальной разработки |

Окружения: `dev` (локально + отдельный бот `@ezokot_dev_bot`, туннель `cloudflared` для HTTPS Mini App) и `prod` (Railway, @ezokot_bot). Миграции применяются на старте сервиса (`drizzle-kit migrate` в pre-deploy команде Railway).

Бэкапы: Railway Postgres снапшоты + еженедельный `pg_dump` по cron в Volume (минимум).

## 10. Наблюдаемость
- Логи: `pino` JSON в stdout (Railway собирает). Никаких текстов вопросов и дат рождения в логах, только id.
- Ошибки и алерты: админ-сообщения в Telegram от бота (упавшая генерация, превышение расходов, ошибка оплаты).
- Метрики продукта: таблица `events` (белый список и схемы props в `modules/analytics/events.ts`, запись через `track`), SQL в `docs/analytics.sql`, в боте `/stats [days]` (сводка против целей MVP), `/spend` (LLM за 7 дней) и отчёт админам в 10:00 МСК.

## 11. Качество
- `pnpm check` = typecheck + lint + test во всех пакетах. CI на GitHub Actions на каждый push/PR.
- Vitest. Обязательные тесты: всё в `core`, initData, платежи (идемпотентность, неверная сумма, повторный вебхук), списание кредитов (гонка двух запросов), лимиты, парсер LLM-ответа.
- Интеграционные тесты сервера на реальном Postgres (docker compose `postgres:16` локально и service-контейнер в CI).
