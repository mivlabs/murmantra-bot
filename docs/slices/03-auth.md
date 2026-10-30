# Кусок 03: Авторизация через initData и профиль

Ветка: `slice/03-auth`. Зависит от: 02.

## Контекст
Прочитай `CLAUDE.md`, `docs/architecture.md` разделы 4–5, `docs/business-processes.md` 2.1, `docs/data-model.md` (таблица `users`). Сервер, схема БД и тестовая инфраструктура есть.

Сначала покажи план (5–10 пунктов) и начинай после подтверждения.

## Задача
1. `src/auth/initData.ts`: проверка подписи по официальному алгоритму Telegram Mini Apps (секрет `HMAC_SHA256(key="WebAppData", BOT_TOKEN)`, data-check-string из отсортированных пар без `hash`), `timingSafeEqual`, `auth_date` не старше 24 ч. Возвращает разобранные `user`, `start_param`, `auth_date`. Без внешних библиотек или с `@telegram-apps/init-data-node` (если берёшь библиотеку, всё равно напиши тесты на свои векторы).
2. `authMiddleware`: заголовок `Authorization: tma <initData>`, кладёт в контекст `user` из БД. Dev-режим: при `DEV_AUTH_USER_ID` и `NODE_ENV=development` подставляет этого пользователя.
3. `packages/contracts`: zod-схемы `Me`, `OnboardingRequest`, `PatchMeRequest`, `ApiError`.
4. `modules/users`: upsert по Telegram ID (обновляем first_name/username/language_code при каждом входе), генерация `ref_code` (8 символов base32 без похожих символов, уникальный), `start_param` сохраняется только при первом создании.
5. Роуты: `POST /api/auth`, `GET /api/me`, `POST /api/me/onboarding` (`display_name` 1–40 символов, `birth_date` в диапазоне 1930-01-01…сегодня-10 лет), `PATCH /api/me` (`push_enabled`, `push_hour` 6–12, `tz` из IANA-списка; `city_id` пока принимай и проверяй существование в `cities`).
6. Middleware `requireOnboarded` → `403 not_onboarded`.
7. `GET /api/me` пока отдаёт профиль; балансы и лимиты добавит кусок 09 (оставь в схеме поля опциональными).

## Не делай
- Реферальные награды и совместимость по `start_param` (куски 19). Только сохрани `start_param`.

## Критерии приёмки
- [ ] Подделанная подпись, просроченный `auth_date`, отсутствие заголовка → `401 unauthorized`.
- [ ] Повторный `/auth` не создаёт дубль и не перезаписывает `start_param`.
- [ ] Онбординг с невалидной датой → `400` с понятным сообщением.

## Тесты
Юнит-тесты `initData` на векторах, сгенерированных в тесте тем же алгоритмом с тестовым токеном (валидный, изменённое поле, старый `auth_date`, лишний пробел). Интеграционные тесты роутов на реальной БД.

## В конце
`pnpm check` зелёный, коммиты в ветке, отчёт по формату из `CLAUDE.md`. Не пушь.
