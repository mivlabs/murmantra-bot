import { buildNatalChart, buildPortrait, calcCompat, calcMatrix, MAJORS_DECK } from '@ezokot/core';
import { natalView } from '../modules/natal/natal';
import type { ProductInputs } from './inputs';

/** Тестовые входные данные на каждый продукт: для тестов и `pnpm -F server llm:try`. Вымышленные. */

const card = (i: number, reversed = false) => ({ cardId: MAJORS_DECK[i]!.id, reversed });

const matrixA = calcMatrix({ y: 1990, m: 5, d: 14 });
const matrixB = calcMatrix({ y: 1988, m: 11, d: 3 });

// Вымышленное рождение: 14.05.1990, 07:30 по Москве (UTC+4 летом 1990).
const natal = natalView(
  buildNatalChart({
    dateUtc: new Date('1990-05-14T03:30:00Z'),
    lat: 55.7522,
    lon: 37.6156,
    timeKnown: true,
  }),
  { id: 524901, name_ru: 'Москва', tz: 'Europe/Moscow' },
);

export const SAMPLES: { readonly [K in keyof ProductInputs]: ProductInputs[K] } = {
  daily_card: { spread: 'daily_card', cards: [card(0)] },
  yesno: {
    card: card(7),
    verdict: 'yes',
    question: 'Стоит ли мне завтра сказать начальнику про повышение?',
  },
  tarot3: {
    spread: 'tarot3',
    cards: [card(16), card(14), card(17, true)],
    question: 'Что с моей работой?',
  },
  tarot5: {
    spread: 'tarot5',
    cards: [card(9), card(11), card(2, true), card(15), card(19)],
    question: 'Почему он стал реже писать?',
  },
  followup: {
    spread: 'tarot3',
    cards: [card(16), card(14), card(17)],
    question: 'Что с моей работой?',
    previousTitle: 'После бури наступает ясность',
    followup: 'А уходить сейчас или подождать?',
  },
  matrix_portrait: { portrait: buildPortrait(matrixA) },
  matrix_full: { matrix: matrixA },
  compat_teaser: { compat: calcCompat(matrixA, matrixB) },
  compat_full: { compat: calcCompat(matrixA, matrixB) },
  horary: {
    question: 'Вернётся ли ко мне бывший партнёр?',
    houseLabel: 'отношения, партнёр (7 дом)',
    verdict: 'no',
    testimonies: [
      { stance: 'against', text: 'Управитель вопрошающего и управитель партнёра не образуют аспекта.' },
      { stance: 'against', text: 'Луна без курса: в ближайшее время она не образует точных аспектов.' },
      { stance: 'for', text: 'Венера в благоприятном знаке, но без связи с вопрошающим.' },
    ],
    warnings: ['Луна без курса делает исход вялым и нерешённым.'],
  },
  natal_full: { chart: natal },
};
