import type { ReadingOutput } from '@ezokot/contracts';
import { calcMatrix } from '@ezokot/core';
import { computeCompatInput } from '../readings/compute';
import { computeHorary } from '../readings/horary';
import type { ShareSource } from './model';

/** Тестовые reading для карточек: по одному на шаблон, с длинными текстами и эмодзи. */

export const LONG_QUOTE =
  'Сегодня можно не спешить ⭐: всё важное уже рядом, просто дай ему проявиться и доверься своему ритму, даже если он медленнее 🙂';

export const output = (extra: Partial<ReadingOutput> = {}): ReadingOutput => ({
  title: 'Заголовок',
  paragraphs: ['Абзац.'],
  advice: 'Совет.',
  quote: LONG_QUOTE,
  ...extra,
});

const MOSCOW = { id: 1, name_ru: 'Москва', lat: 55.7522, lon: 37.6156, tz: 'Europe/Moscow' };

function horaryInput(): unknown {
  const r = computeHorary({ now: new Date('2026-11-10T09:07:00Z'), city: MOSCOW, house: 7 });
  if (r.kind !== 'ok') throw new Error('ожидали карту');
  return r.input;
}

export const SOURCES = {
  daily: {
    kind: 'daily_card',
    input: {
      spread: 'daily_card',
      deck: 'majors',
      cards: [{ cardId: 'major-10-wheel-of-fortune', reversed: true }],
      local_date: '2026-11-10',
    },
    output: output(),
  },
  yesno: {
    kind: 'yesno',
    input: {
      spread: 'yesno',
      deck: 'majors',
      cards: [{ cardId: 'major-19-sun', reversed: false }],
      verdict: 'yes',
    },
    output: output({ verdict: 'yes', quote: 'Да ⭐ и ещё раз да.' }),
  },
  spread: {
    kind: 'tarot5',
    input: {
      spread: 'tarot5',
      deck: 'majors',
      cards: [
        { cardId: 'major-00-fool', reversed: false },
        { cardId: 'major-06-lovers', reversed: false },
        { cardId: 'major-12-hanged-man', reversed: true },
        { cardId: 'major-14-temperance', reversed: false },
        { cardId: 'major-18-moon', reversed: false },
      ],
    },
    output: output(),
  },
  portrait: {
    kind: 'matrix_portrait',
    input: { matrix: calcMatrix({ y: 1990, m: 5, d: 17 }) },
    output: output({ quote: 'Ты умеешь растить: людей, идеи, дом.' }),
  },
  horary: {
    kind: 'horary',
    input: horaryInput(),
    output: output({
      verdict: 'yes',
      verdict_label: 'Скорее да',
      timing: { unit: 'weeks', low: 3, high: 4, text_ru: 'ориентировочно 3–4 недели' },
    }),
  },
  compat: {
    kind: 'compat_full',
    input: computeCompatInput('1990-05-17', '1994-11-03'),
    output: output(),
  },
} satisfies Record<string, ShareSource>;

export const LONG_NAMES: [string, string] = ['Александра-Виктория Константиновна', 'Оля ⭐'];
