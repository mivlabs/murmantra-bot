import type { StreamChart } from '@ezokot/contracts';
import { ReadingOutput } from '@ezokot/contracts';
import {
  buildPortrait,
  compatFromPoints,
  getCard,
  getMatrixArcana,
  type Matrix,
} from '@ezokot/core';
import { followupInputSchema, matrixInputSchema, tarotInputSchema } from '../readings/compute';
import { horaryChartView, horaryInputSchema } from '../readings/horary';
import { cleanText, clamp, nameText, quoteText } from './text';

/**
 * Что рисуем на карточке для сторис. Собирается из готового reading (pure, без БД), подписи по
 * решению 04.11 в design-direction: «карта дня · Мир», «мой расклад · Луна», «мой аркан ·
 * Император», «ответ звёзд · скорее да». Кот не рассказчик: никаких «кот говорит».
 */
export type ShareTemplate = 'single' | 'spread' | 'portrait' | 'horary' | 'compat';

export interface ShareCard {
  cardId: string;
  name: string;
  reversed?: boolean;
  /** Подпись под мини-картой (роль энергии в портрете). */
  caption?: string;
}

export interface ShareCardModel {
  template: ShareTemplate;
  /** Подпись капсом над заголовком. */
  label: string;
  /** Крупный заголовок: название карты, вердикт. */
  title: string;
  /** Строка под заголовком (срок хорара, перевёрнутая карта). */
  subtitle?: string;
  /** Цитата ≤ 120 символов. */
  quote: string;
  /** id карты, чей арт идёт фоном; null: фон бренда. */
  background: string | null;
  cards?: ShareCard[];
  wheel?: StreamChart;
  names?: [string, string];
  /** Подпись-ссылка внизу (`t.me/ezokot_bot/app`). */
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
/** Фон хорара, как в концепте v6 (`storyArt = '17-star'`). */
export const HORARY_BACKGROUND = 'major-17-star';

const cardName = (id: string) => {
  try {
    return getCard(id).name_ru;
  } catch {
    return 'Карта';
  }
};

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
  extra: { link: string; names?: [string | null, string | null] },
): ShareCardModel | null {
  const parsed = ReadingOutput.safeParse(src.output);
  if (!parsed.success) return null;
  const output = parsed.data;
  const quote = quoteOf(output);
  const base = { quote, link: extra.link };

  switch (src.kind) {
    case 'daily_card':
    case 'yesno': {
      const inp = tarotInputSchema.safeParse(src.input);
      if (!inp.success) return null;
      const c = inp.data.cards[0];
      if (!c) return null;
      const name = cardName(c.cardId);
      const card = { cardId: c.cardId, name, reversed: c.reversed };
      if (src.kind === 'daily_card') {
        return {
          ...base,
          template: 'single',
          label: 'карта дня',
          title: name,
          ...(c.reversed ? { subtitle: 'перевёрнутая' } : {}),
          background: c.cardId,
          cards: [card],
        };
      }
      const verdict = output.verdict ?? inp.data.verdict ?? 'maybe';
      return {
        ...base,
        template: 'single',
        label: `да или нет · ${name}`,
        title: YESNO_TITLES[verdict] ?? 'Может быть',
        background: c.cardId,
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
        name: cardName(c.cardId),
        reversed: c.reversed,
      }));
      const last = cards[cards.length - 1];
      if (!last) return null;
      return {
        ...base,
        template: 'spread',
        label: 'мой расклад',
        title: last.name,
        background: last.cardId,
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
        background: personality.arcana.card_id,
        cards: energies.map((e) => ({
          cardId: e.arcana.card_id,
          name: e.arcana.name_ru,
          caption: e.title.toLowerCase(),
        })),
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
        background: center.card_id,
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
        background: HORARY_BACKGROUND,
        ...(inp.success ? { wheel: horaryChartView(inp.data) } : {}),
      };
    }
    default:
      return null;
  }
}
