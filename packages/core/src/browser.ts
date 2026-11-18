/**
 * Браузерный вход `@ezokot/core/browser`: всё, что нужно клиенту, без модулей Node.
 * Корень пакета тянет `tarot/rng` (`node:crypto`), поэтому во фронт импортируем только отсюда.
 * Случайность в браузере не нужна: карты тянет сервер.
 */
export * from './tarot/types';
export * from './tarot/deck';
export * from './tarot/art';
export * from './tarot/spreads';
export * from './tarot/yesno';
export * from './matrix';
export * from './catalog';
export * from './natal/ru';
