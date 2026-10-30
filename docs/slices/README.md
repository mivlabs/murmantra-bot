# Промпты для сессий Claude Code: как пользоваться

## Перед первым куском (руками, 5 минут)
1. Создай пустой репозиторий на GitHub (например `ezokot`) и склонируй.
2. Разложи файлы из папки проекта:
   - `architecture/CLAUDE.md` → корень репо `CLAUDE.md`
   - `architecture/architecture.md`, `business-processes.md`, `data-model.md` → `docs/`
   - `tz-mvp.md`, `design-direction.md` → `docs/`
   - `concept/ezokot-concept.html`, `concept/mascot.jpg`, `concept/face.jpg` → `docs/design/` (html переименуй в `concept.html`)
   - `brand/mascot-master.jpg`, `brand/style-ref-sun-card.jpg` → `docs/design/brand/`
   - эта папка `prompts/` → `docs/slices/`
3. Закоммить в `main` и запушь.

## Цикл одного куска
1. Новая сессия Claude Code в репо, на свежем `main`.
2. Вставь содержимое `docs/slices/NN-*.md` как первое сообщение. Сессия покажет план, ты подтверждаешь.
3. Сессия работает в ветке `slice/NN-*`, в конце даёт отчёт. Она не пушит.
4. Новая сессия-ревьюер: вставь `review.md`, подставив `NN`. Если есть 🔴/🟠, отдай «Промпт на исправления» сессии-исполнителю (той же, если контекст жив, или новой).
5. Смотришь сама, пушишь, мержишь в `main`.

## Порядок и зависимости
```
01 bootstrap
├─ 02 server ─ 03 auth ─ 04 bot ─ 05 deploy (★ первый показ в Telegram)
│                  │
│                  └─ 11 web-skeleton ─────────────┐
├─ 06 core-tarot ──┐                               │
├─ 07 core-matrix ─┴─ 08 llm ─ 09 readings ─ 10 payments
│                                  │             │
│                                  └─ 12 onboarding+portrait (нужны 09, 11)
│                                        └─ 13 home+daily ─ 14 ask+paywall (нужен 10)
├─ 15 core-astro ─ 16 core-horary ─ 17 horary-server (нужны 09, 10) ─ 18 horary-web (нужен 14)
│
├─ 19 compat+referrals (нужны 10, 14)
├─ 20 share-cards (нужен 14)
├─ 21 push (нужны 09, 13)
├─ 22 analytics+admin (нужны 10, 14)
└─ 23 launch-readiness (всё)
```
**Можно параллельно** (разные части репо, конфликтов почти нет): 06, 07, 15 в любой момент после 01; 11 параллельно с 06–10; 16 параллельно с бэкендом; 19, 20, 21, 22 параллельно друг с другом после 14.

**Рекомендованная очередь на 2 недели**
| Дни | Куски |
|---|---|
| 1 | 01, 02, 06 ∥ 07 |
| 2 | 03, 04, 05 ∥ 15 |
| 3–4 | 08, 09 ∥ 11 ∥ 16 |
| 5–6 | 10, 12, 13 |
| 7–8 | 14, 17, 18 |
| 9–10 | 19 ∥ 20 ∥ 21 ∥ 22 |
| 11–12 | 23, тест на 10–20 знакомых |

## Что нужно от тебя по ходу (ручные шаги)
- Кусок 05: Railway (проект, Postgres, Volume, переменные, домен), BotFather (`/newapp`, short name `app`), dev-бот `@ezokot_dev_bot`.
- Ключ Anthropic API (console.anthropic.com, сингапурская карта) к куску 08.
- Вычитать тексты: значения карт (06), арканы (07), промпты и примеры ответов (08), `/terms` (04, 23).
- Сверить 5 эталонных дат матрицы в онлайн-калькуляторе (07).
- Арт 22 старших арканов и маскотов от продуктовой ветки: кладутся в `apps/web/public/assets/arcana/<cardId>.webp` (и `apps/server/assets/arcana/` для сторис), код подхватит сам. Имена файлов = `cardId` из `deck.ru.json` (`major-00-fool` … `major-21-world`).
