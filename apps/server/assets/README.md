# Ассеты карточек для сторис

Используются только сервером (`src/modules/share`, рендер satori + resvg).

- `fonts/`: Old Standard TT (400, 400 italic, 700) и Libre Franklin (600) в woff из пакетов
  `@fontsource/*`, латиница и кириллица. Лицензия SIL Open Font License 1.1, тексты лицензий
  рядом (`LICENSE-*.txt`).
- `arcana/<cardId>.jpg`: гравюры 22 старших арканов и трёх арканов матрицы (8, 11, 22), 600×900
  JPEG на бумаге листка (resvg не читает webp). Рисует генератор `tools/deck` (`render.mjs`),
  тот же, что делает webp для Mini App.

Гравюры нарисованы кодом в репозитории (`tools/deck/lino.js`), сторонних изображений в них нет.
