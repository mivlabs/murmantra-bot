import {
  getCard,
  getMatrixArcana,
  getSpread,
  NATAL_POINT_RU,
  portraitFallbackText,
  SIGN_RU,
  type DrawnCard,
  type NatalPointId,
  type PointId,
  type SpreadId,
} from '@ezokot/core';
import type { LlmKind, ProductInputs } from './inputs';
import { firstSentence, truncateAtWord, type ParsedReading } from './parse';
import { POINT_LABELS } from './prompts/format';

/**
 * Ответ того же формата, что даёт LLM, но из готовых текстов колоды и арканов.
 * Нужен, когда бесплатный потолок исчерпан или API недоступен (docs/architecture.md раздел 6).
 */

function cardLine(position: string, drawn: DrawnCard): { line: string; meaning: string } {
  const card = getCard(drawn.cardId);
  const meaning = drawn.reversed ? card.meaning_reversed : card.meaning_upright;
  const orientation = drawn.reversed ? ', перевёрнутая' : '';
  return { line: `${position}: ${card.name_ru}${orientation}. ${meaning}`, meaning };
}

function spreadParagraphs(spread: SpreadId, cards: readonly DrawnCard[]) {
  const positions = getSpread(spread).positions;
  const items = cards.map((c, i) => cardLine(positions[i]?.name_ru ?? `Позиция ${i + 1}`, c));
  return { paragraphs: items.map((i) => i.line), last: items.at(-1)?.meaning ?? '' };
}

function pointParagraph(id: PointId, n: number): string {
  const a = getMatrixArcana(n);
  return `${capitalize(POINT_LABELS[id])}: ${a.name_ru}. ${a.description} Сильные стороны: ${a.keywords_plus.join(', ')}. Зоны роста: ${a.keywords_minus.join(', ')}.`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function make(
  title: string,
  paragraphs: string[],
  advice: string,
  quoteSource: string,
): ParsedReading {
  return {
    title: truncateAtWord(title, 60),
    paragraphs,
    advice,
    quote: truncateAtWord(firstSentence(quoteSource)),
  };
}

const VERDICT_TITLE = { yes: 'Скорее да', no: 'Скорее нет', maybe: 'Пока неясно' } as const;
const HORARY_TITLE = {
  yes: 'Карта говорит да',
  no: 'Карта говорит нет',
  unclear: 'Карта не даёт ответа',
} as const;

/** О чём говорит планета: подпись к позиции в шаблонном толковании. */
const NATAL_FALLBACK_TOPIC: Partial<Record<NatalPointId, string>> = {
  sun: 'Солнце показывает ядро характера: чем ты светишься и что даёт тебе силы.',
  moon: 'Луна говорит о чувствах и о том, что нужно тебе для покоя и опоры.',
  mercury: 'Меркурий описывает, как ты думаешь, учишься и разговариваешь.',
  venus: 'Венера показывает, что тебя притягивает и как ты выражаешь любовь.',
  mars: 'Марс говорит о том, как ты действуешь и добиваешься своего.',
  jupiter: 'Юпитер подсказывает, где тебе легче расти и где встречается удача.',
  saturn: 'Сатурн показывает, где нужна дисциплина и где ждёт проверка на прочность.',
  node: 'Северный узел указывает направление роста.',
};

const signRu = (sign: string): string =>
  Object.prototype.hasOwnProperty.call(SIGN_RU, sign)
    ? SIGN_RU[sign as keyof typeof SIGN_RU]
    : sign;

type Builders = { [K in LlmKind]: (input: ProductInputs[K]) => ParsedReading };

const BUILDERS: Builders = {
  daily_card: ({ cards }) => {
    const drawn = cards[0];
    if (!drawn) return make('Карта дня', [], '', '');
    const card = getCard(drawn.cardId);
    const keywords = drawn.reversed ? card.keywords_reversed : card.keywords_upright;
    const { paragraphs, last } = spreadParagraphs('daily_card', cards);
    return make(
      card.name_ru,
      paragraphs,
      `Присмотрись сегодня к теме: ${keywords.slice(0, 2).join(', ')}.`,
      last,
    );
  },

  yesno: ({ card: drawn, verdict }) => {
    const card = getCard(drawn.cardId);
    const meaning = drawn.reversed ? card.meaning_reversed : card.meaning_upright;
    return make(
      VERDICT_TITLE[verdict],
      [
        `Выпала карта «${card.name_ru}»${drawn.reversed ? ' в перевёрнутом положении' : ''}. ${meaning}`,
      ],
      'Реши по ощущению: карта лишь подсвечивает ответ.',
      meaning,
    );
  },

  tarot3: ({ cards }) => {
    const { paragraphs, last } = spreadParagraphs('tarot3', cards);
    return make(
      getSpread('tarot3').title_ru,
      paragraphs,
      'Выбери одну карту из трёх и подумай, как она отзывается в твоей ситуации.',
      last,
    );
  },

  tarot5: ({ cards }) => {
    const { paragraphs, last } = spreadParagraphs('tarot5', cards);
    return make(
      getSpread('tarot5').title_ru,
      paragraphs,
      'Начни с позиции «Что мешает»: именно там проще всего что-то поменять.',
      last,
    );
  },

  followup: ({ spread, cards }) => {
    const { paragraphs } = spreadParagraphs(spread, cards);
    return make(
      'Те же карты, свежий взгляд',
      [
        'Сейчас не получилось ответить подробно, поэтому вот то, что говорят твои карты.',
        ...paragraphs,
      ],
      'Попробуй задать уточнение ещё раз чуть позже.',
      paragraphs[0] ?? '',
    );
  },

  matrix_portrait: ({ portrait }) => {
    const paragraphs = portraitFallbackText(portrait).split('\n\n');
    return make(
      'Твой портрет по матрице',
      paragraphs,
      'Сопоставь три аркана со своей жизнью и отметь, какой узнаётся сильнее.',
      paragraphs[0] ?? '',
    );
  },

  matrix_full: ({ matrix }) => {
    const ids: PointId[] = [
      'A',
      'B',
      'E',
      'C',
      'D',
      'purposePersonal',
      'purposeSocial',
      'purposeSpiritual',
    ];
    const paragraphs = ids.map((id) => pointParagraph(id, matrix[id]));
    return make(
      'Твоя матрица судьбы',
      paragraphs,
      'Начни с точки, которая откликнулась сильнее всего.',
      paragraphs[0] ?? '',
    );
  },

  compat_teaser: ({ compat }) => {
    const paragraphs = [
      pointParagraph('E', compat.key.center).replace(/^[^:]+:/u, 'Центр пары:'),
      pointParagraph('relationsCenter', compat.key.relations),
      pointParagraph('D', compat.key.karmicTask).replace(/^[^:]+:/u, 'Задача пары:'),
    ];
    return make(
      'Ваша совместимость',
      paragraphs,
      'Обсудите вместе, какая из трёх тем вам ближе.',
      paragraphs[0] ?? '',
    );
  },

  compat_full: ({ compat }) => {
    const paragraphs = [
      pointParagraph('E', compat.points.E).replace(/^[^:]+:/u, 'Центр пары:'),
      pointParagraph('relationsCenter', compat.points.relationsCenter),
      pointParagraph('moneyCenter', compat.points.moneyCenter),
      pointParagraph('wealthCross', compat.points.wealthCross),
      pointParagraph('D', compat.points.D).replace(/^[^:]+:/u, 'Задача пары:'),
      pointParagraph('purposePersonal', compat.points.purposePersonal),
    ];
    return make(
      'Ваша совместимость: разбор',
      paragraphs,
      'Выберите одну тему из разбора и обсудите её в ближайшие дни.',
      paragraphs[0] ?? '',
    );
  },

  natal_full: ({ chart }) => {
    const paragraphs = chart.points
      .filter((pt) => NATAL_FALLBACK_TOPIC[pt.id])
      .map((pt) => {
        const sign = signRu(pt.sign);
        const house = pt.house !== null ? `, ${pt.house} дом` : '';
        return `${NATAL_POINT_RU[pt.id]} в знаке ${sign}${house}. ${NATAL_FALLBACK_TOPIC[pt.id]}`;
      });
    if (!chart.time_known) {
      paragraphs.push('Время рождения неизвестно, поэтому Асцендента и домов в карте нет.');
    }
    return make(
      'Твоя натальная карта',
      [
        'Сейчас не получилось написать подробное толкование, поэтому вот главное из твоей карты.',
        ...paragraphs,
      ],
      'Начни с Солнца и Луны: сравни, как они проявляются в твоей жизни.',
      'Твоя карта описывает силы, а выбор, как ими пользоваться, за тобой.',
    );
  },

  horary: ({ verdict, testimonies, timing, warnings }) => {
    const paragraphs = [
      `Короткий ответ: ${verdict === 'yes' ? 'да' : verdict === 'no' ? 'нет' : 'однозначного ответа в карте нет'}.`,
      ...testimonies.map((t) => t.text),
      ...(timing ? [`Срок: ${timing}.`] : []),
      ...warnings,
    ];
    return make(
      HORARY_TITLE[verdict],
      paragraphs,
      'Относись к ответу как к подсказке: решение остаётся за тобой.',
      paragraphs[0] ?? '',
    );
  },
};

export function fallbackReading<K extends LlmKind>(
  kind: K,
  input: ProductInputs[K],
): ParsedReading {
  return (BUILDERS[kind] as (i: ProductInputs[K]) => ParsedReading)(input);
}
