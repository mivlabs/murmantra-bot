# Кусок 10: Оплата Telegram Stars

Ветка: `slice/10-payments`. Зависит от: 04, 09.

## Контекст
Прочитай `CLAUDE.md`, `docs/architecture.md` раздел 8, `docs/business-processes.md` 2.4–2.5, `docs/data-model.md` (orders, payments, credit_ledger). Сверься с актуальной документацией Telegram Bot API по Stars: `createInvoiceLink` (currency `XTR`, пустой `provider_token`), `pre_checkout_query`, `successful_payment`, `refundStarPayment`.

Сначала покажи план (5–10 пунктов) и начинай после подтверждения.

## Задача
1. `modules/payments`:
   - `createOrder(db, user, sku)` → order + `invoice_url` через `createInvoiceLink` (title и description из каталога, payload = order_id, цена из каталога).
   - `validatePreCheckout(db, query)`: order существует, `status=created`, пользователь совпадает, сумма и валюта совпадают, не старше 24 ч. Ответ ≤ 10 сек, на любую ошибку `ok=false` с понятным текстом.
   - `fulfill(db, message)`: одна транзакция: insert `payments` (конфликт по `telegram_payment_charge_id` → выход без действий), `orders.status=paid`, `credit_ledger` +N по каталогу, событие `payment_succeeded`. Сообщение пользователю в бот «Оплата прошла, возвращайся в приложение» с кнопкой web_app.
   - `refund(db, chargeId, adminId)`: `refundStarPayment`, `payments.status=refunded`, списание неиспользованных кредитов этой покупки (баланс не уходит в минус), событие.
2. `POST /api/orders {sku}` → `{order_id, invoice_url}`. Хук из куска 09: при `402` сразу создаём order и возвращаем `invoice_url`.
3. Обработчики бота: `pre_checkout_query`, `message:successful_payment`.
4. Админ-команды: `/refund <charge_id>`, `/grant <user_id> <credit_kind> <n>` (для посевов и инфлюенсеров), `/user <id>` (балансы, покупки).
5. Cron: orders `created` старше 24 ч → `expired`.

## Критерии приёмки
- [ ] Повторный `successful_payment` с тем же charge_id не начисляет второй раз.
- [ ] pre_checkout с изменённой суммой, чужим пользователем, оплаченным order → `ok=false`.
- [ ] Пакет `horary3` начисляет 3 кредита.
- [ ] Возврат после частичного использования пакета списывает только остаток.
- [ ] Админ-команды недоступны не-админам (молча игнорируются).

## Тесты
Интеграционные с подменённым Bot API (перехват исходящих вызовов). Ручная проверка в отчёте: как оплатить через dev-бота в тестовой среде Telegram.

## В конце
`pnpm check` зелёный, коммиты в ветке, отчёт по формату из `CLAUDE.md`. Не пушь.
