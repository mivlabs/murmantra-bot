# Кусок 04: Бот: вебхук и базовые команды

Ветка: `slice/04-bot-basics`. Зависит от: 03.

## Контекст
Прочитай `CLAUDE.md`, `docs/architecture.md` разделы 3, 5, 9, `docs/business-processes.md` 2.5 (п. 5–6) и 5 (`/deleteme`).

Сначала покажи план (5–10 пунктов) и начинай после подтверждения.

## Задача
1. grammY, `src/bot/index.ts`: создание `Bot`, вебхук `POST /bot/webhook` через `webhookCallback(bot, "hono")`, проверка `X-Telegram-Bot-Api-Secret-Token` = `BOT_WEBHOOK_SECRET`.
2. `/start [payload]`: приветствие в тоне бренда + inline-кнопка `web_app` на `PUBLIC_URL` (payload пробрасывай как `startapp`, чтобы ссылки `ref_`/`compat_` работали и из чата). Upsert пользователя теми же функциями `modules/users`.
3. `/terms`: текст пользовательского соглашения и дисклеймера «развлекательный сервис, не консультация» из `src/bot/texts/terms.md` (черновик напиши сам, Мария отредактирует).
4. `/paysupport`: ответ пользователю + пересылка сообщения всем админам с её Telegram ID и username.
5. `/help`, `/deleteme` (с подтверждением inline-кнопкой; удаление по `docs/data-model.md`, раздел «Правила»).
6. `src/bot/admin.ts`: guard `isAdmin` (`users.is_admin` или `ADMIN_TELEGRAM_IDS`), функция `notifyAdmins(text)` для алертов, которую будут звать другие модули.
7. Скрипт `pnpm -F server bot:setup`: `setWebhook` (с `secret_token`, `allowed_updates`: message, callback_query, pre_checkout_query), `setMyCommands`, `setChatMenuButton` (web_app на `PUBLIC_URL`).
8. В dev можно запускать бота long-polling’ом (`BOT_MODE=polling`), добавь это в `config.ts`.

## Не делай
- Обработчики платежей (кусок 10), админ-команды `/refund`, `/grant`, `/stats` (куски 10 и 22).

## Критерии приёмки
- [ ] Запрос на вебхук без правильного secret-заголовка → `401`, апдейт не обрабатывается.
- [ ] `/start ref_ABC` в чате даёт кнопку, открывающую Mini App с `startapp=ref_ABC`.
- [ ] `/deleteme` после подтверждения удаляет данные, повторный `/start` создаёт чистого пользователя.

## Тесты
Тесты обработчиков через grammY с подменённым `api` (transformer, который перехватывает исходящие вызовы). Тест проверки secret-заголовка.

## В конце
`pnpm check` зелёный, коммиты в ветке, отчёт по формату из `CLAUDE.md`. Не пушь.
