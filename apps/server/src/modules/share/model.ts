import type { StreamChart } from '@ezokot/contracts';
import { ReadingOutput } from '@ezokot/contracts';
import {
  buildAlmanac,
  buildPortrait,
  compatFromPoints,
  getCard,
  getMatrixArcana,
  MONTHS_GENITIVE_RU,
  type Matrix,
  type MatrixArcana,
} from '@ezokot/core';
import { followupInputSchema, matrixInputSchema, tarotInputSchema } from '../readings/compute';
import { horaryChartView, horaryInputSchema } from '../readings/horary';
import { cleanText, clamp, nameText, quoteText } from './text';

/**
 * Что рисуем на карточке для сторис. Собирается из готового reading (pure, без БД). Карточка
 * это листок календаря: вверху полоса («Ноябрь / Вторник», «Мой расклад / 17 ноября»), в центре
 * карта, вердикт или колесо, внизу фраза. Текст вопроса в модель не попадает: сторис публична.
 */
export type ShareTemplate = 'leaf' | 'verdict' | 'spread' | 'portrait' | 'horary' | 'compat';

export interface ShareCard {
  cardId: string;
  name: string;
  reversed?: boolean;
  /** Файл гравюры, если он не совпадает с id карты (арканы матрицы 8, 11, 22). */
  artId?: string;
}

export interface ShareCardModel {
  template: ShareTemplate;
  /** Подпись к сторис и мелкая подпись на карточке: «карта дня», «мой расклад». */
  label: string;
  /** Главное слово карточки: название карты, вердикт. */
  title: string;
  /** Строка под заголовком (срок хорара, «перевёрнутая»). */
  subtitle?: string;
  /** Цитата ≤ 120 символов. */
  quote: string;
  /** Полоса вверху листка: слева и справа. */
  bar: [string, string];
  /** Листок дня: число месяца крупно. */
  day?: number;
  /** Красный день календаря: число и полоса киноварью. */
  red?: boolean;
  cards?: ShareCard[];
  wheel?: StreamChart;
  names?: [string, string];
  /** Адрес внизу листка (`t.me/ezokot_bot/app`). */
  link: string;
}

export interface ShareSource {
  kind: string;
  input: unknown;
  output: unknown;
}

const YESNO_TITLES: Record<string, string> = { yes: 'Да', no: 'Нет', maybe: 'Может быть' };
const HORARY_TITLES: Record<string, string> = {
  yes: 'Скорее да',
  no: 'Скорее нет',
  unclear: 'Пока рано',
};

const ROMAN: readonly [number, string][] = [
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];
/** Римская цифра аркана (0 остаётся «0»). */
export function roman(n: number): string {
  if (n <= 0) return '0';
  let rest = n;
  let out = '';
  for (const [value, sym] of ROMAN) {
    while (rest >= value) {
      out += sym;
      rest -= value;
    }
  }
  return out;
}

const cardInfo = (id: string): { name: string; roman: string } => {
  try {
    const c = getCard(id);
    return { name: c.name_ru, roman: c.arcana === 'major' ? roman(c.rank) : '' };
  } catch {
    return { name: 'Карта', roman: '' };
  }
};

/** В матрице 8 это Справедливость, 11 это Сила, 22 это Шут: у них гравюра с номером матрицы. */
const MATRIX_ART: Readonly<Record<number, string>> = {
  8: 'matrix-08-justice',
  11: 'matrix-11-strength',
  22: 'matrix-22-fool',
};
const arcanaCard = (a: MatrixArcana): ShareCard => {
  const artId = MATRIX_ART[a.number];
  return { cardId: a.card_id, name: a.name_ru, ...(artId ? { artId } : {}) };
};

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** «17 ноября» по ISO-дате; не дата → пустая строка. */
function dateLabel(date: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!m) return '';
  return `${Number(m[3])} ${MONTHS_GENITIVE_RU[Number(m[2]) - 1] ?? ''}`.trim();
}

/**
 * Фраза, если в ответе нет ни цитаты, ни совета. Первый абзац не берём: в нём бывает личное
 * (пересказ вопроса, обстоятельства), а карточка уходит в публичную сторис.
 */
export const NEUTRAL_QUOTE = 'Доверься себе: ответ уже рядом';

function quoteOf(output: ReadingOutput): string {
  return quoteText(output.quote || output.advice || '') || NEUTRAL_QUOTE;
}

/** Модель карточки; null: reading ещё не готов или вид не шарится. */
export function buildShareModel(
  src: ShareSource,
  extra: {
    link: string;
    names?: [string | null, string | null];
    /** Местная дата reading (`YYYY-MM-DD`): правая подпись полосы и число листка дня. */
    date?: string;
  },
): ShareCardModel | null {
  const parsed = ReadingOutput.safeParse(src.output);
  if (!parsed.success) return null;
  const output = parsed.data;
  const quote = quoteOf(output);
  const when = dateLabel(extra.date);
  const base = { quote, link: extra.link };

  switch (src.kind) {
    case 'daily_card':
    case 'yesno': {
      const inp = tarotInputSchema.safeParse(src.input);
      if (!inp.success) return null;
      const c = inp.data.cards[0];
      if (!c) return null;
      const info = cardInfo(c.cardId);
      const card = { cardId: c.cardId, name: info.name, reversed: c.reversed };
      if (src.kind === 'daily_card') {
        // Листок дня: дата из самого расклада (сутки пользователя), иначе переданная.
        const date = dateLabel(inp.data.local_date) ? inp.data.local_date : extra.date;
        const a = date && dateLabel(date) ? buildAlmanac(date) : null;
        return {
          ...base,
          template: 'leaf',
          label: 'карта дня',
          title: info.name,
          subtitle: [info.roman, c.reversed ? 'перевёрнутая' : ''].filter(Boolean).join(' · '),
          bar: a ? [cap(a.month_ru), cap(a.weekday_ru)] : ['Листок дня', ''],
          ...(a ? { day: a.day, red: a.red } : {}),
          cards: [card],
        };
      }
      const verdict = output.verdict ?? inp.data.verdict ?? 'maybe';
      return {
        ...base,
        template: 'verdict',
        label: `одна карта · ${info.name}`,
        title: YESNO_TITLES[verdict] ?? 'Может быть',
        bar: ['Одна карта', when],
        cards: [card],
      };
    }
    case 'tarot3':
    case 'tarot5':
    case 'tarot7':
    case 'followup': {
      const inp =
        src.kind === 'followup'
          ? followupInputSchema.safeParse(src.input)
          : tarotInputSchema.safeParse(src.input);
      if (!inp.success) return null;
      const cards = inp.data.cards.slice(0, 5).map((c) => ({
        cardId: c.cardId,
        name: cardInfo(c.cardId).name,
        reversed: c.reversed,
      }));
      const last = cards[cards.length - 1];
      if (!last) return null;
      return {
        ...base,
        template: 'spread',
        label: 'мой расклад',
        title: last.name,
        bar: ['Мой расклад', when],
        cards,
      };
    }
    case 'matrix_portrait':
    case 'matrix_full': {
      const inp = matrixInputSchema.safeParse(src.input);
      if (!inp.success) return null;
      let energies;
      try {
        energies = buildPortrait(inp.data.matrix as unknown as Matrix).energies;
      } catch {
        return null;
      }
      const [personality] = energies;
      return {
        ...base,
        template: 'portrait',
        label: 'мой аркан',
        title: personality.arcana.name_ru,
        bar: ['Мой аркан', roman(personality.arcana.number)],
        cards: energies.map((e) => arcanaCard(e.arcana)),
      };
    }
    case 'compat_teaser':
    case 'compat_full': {
      const inp = matrixInputSchema.safeParse(src.input);
      if (!inp.success) return null;
      let center;
      try {
        center = getMatrixArcana(compatFromPoints(inp.data.matrix as unknown as Matrix).key.center);
      } catch {
        return null;
      }
      const [a, b] = extra.names ?? [null, null];
      return {
        ...base,
        template: 'compat',
        label: 'наша пара',
        title: center.name_ru,
        subtitle: 'центр пары',
        bar: ['Наша пара', roman(center.number)],
        cards: [arcanaCard(center)],
        names: [nameText(a, 'Я'), nameText(b, 'Ты')],
      };
    }
    case 'horary': {
      const inp = horaryInputSchema.safeParse(src.input);
      const verdict = output.verdict ?? 'unclear';
      const title = clamp(
        cleanText(output.verdict_label ?? '') || (HORARY_TITLES[verdict] ?? 'Пока рано'),
        24,
      );
      return {
        ...base,
        template: 'horary',
        label: 'ответ звёзд',
        title,
        ...(output.timing ? { subtitle: cleanText(output.timing.text_ru) } : {}),
        bar: ['Ответ звёзд', when],
        ...(inp.success ? { wheel: horaryChartView(inp.data) } : {}),
      };
    }
    default:
      return null;
  }
}
