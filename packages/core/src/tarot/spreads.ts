export type SpreadId = 'daily_card' | 'yesno' | 'tarot3' | 'tarot5' | 'tarot7';

export interface SpreadPosition {
  key: string;
  name_ru: string;
}

export interface SpreadDef {
  id: SpreadId;
  title_ru: string;
  positions: readonly SpreadPosition[];
  /** Доступен ли в MVP */
  mvp: boolean;
}

export const SPREADS: Readonly<Record<SpreadId, SpreadDef>> = {
  daily_card: {
    id: 'daily_card',
    title_ru: 'Карта дня',
    mvp: true,
    positions: [{ key: 'energy', name_ru: 'Энергия дня' }],
  },
  yesno: {
    id: 'yesno',
    title_ru: 'Да или нет',
    mvp: true,
    positions: [{ key: 'answer', name_ru: 'Ответ' }],
  },
  tarot3: {
    id: 'tarot3',
    title_ru: 'Три карты',
    mvp: true,
    positions: [
      { key: 'past', name_ru: 'Прошлое' },
      { key: 'present', name_ru: 'Настоящее' },
      { key: 'future', name_ru: 'Будущее' },
    ],
  },
  tarot5: {
    id: 'tarot5',
    title_ru: 'Что он думает',
    mvp: true,
    positions: [
      { key: 'thoughts', name_ru: 'Мысли' },
      { key: 'feelings', name_ru: 'Чувства' },
      { key: 'actions', name_ru: 'Действия' },
      { key: 'obstacle', name_ru: 'Что мешает' },
      { key: 'outcome', name_ru: 'Итог' },
    ],
  },
  // Заготовка на v2: позиции уточним при запуске продукта.
  tarot7: {
    id: 'tarot7',
    title_ru: 'Отношения',
    mvp: false,
    positions: [
      { key: 'you', name_ru: 'Ты' },
      { key: 'partner', name_ru: 'Партнёр' },
      { key: 'connection', name_ru: 'Что вас связывает' },
      { key: 'strengths', name_ru: 'Что даёт силу' },
      { key: 'challenges', name_ru: 'Что мешает' },
      { key: 'advice', name_ru: 'Совет' },
      { key: 'outlook', name_ru: 'Перспектива' },
    ],
  },
};

export function getSpread(id: SpreadId): SpreadDef {
  return SPREADS[id];
}
