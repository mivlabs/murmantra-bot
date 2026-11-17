import {
  getCard,
  getMatrixArcana,
  getSpread,
  POINT_IDS,
  type CompatMatrix,
  type DrawnCard,
  type Matrix,
  type PointId,
  type SpreadId,
} from '@ezokot/core';

export interface ProductPrompt<I> {
  /** Стабильная часть: общий блок, инструкции продукта и эталоны. Кэшируется. */
  system: string;
  /** Переменная часть: входные данные запроса. */
  buildUser(input: I): string;
}

/** Текст пользователя в тег, без возможности закрыть тег изнутри. */
export function tag(name: string, text: string): string {
  const safe = text.replace(/[<>]/g, ' ').trim();
  return `<${name}>${safe}</${name}>`;
}

export function describeCards(spread: SpreadId, cards: readonly DrawnCard[]): string {
  const positions = getSpread(spread).positions;
  return cards
    .map((drawn, i) => {
      const card = getCard(drawn.cardId);
      const position = positions[i]?.name_ru ?? `Позиция ${i + 1}`;
      const keywords = drawn.reversed ? card.keywords_reversed : card.keywords_upright;
      const meaning = drawn.reversed ? card.meaning_reversed : card.meaning_upright;
      return `${i + 1}. ${position}: ${card.name_ru} (${drawn.reversed ? 'перевёрнутая' : 'прямая'}). Ключевые слова: ${keywords.join(', ')}. Значение: ${meaning}`;
    })
    .join('\n');
}

export const POINT_LABELS: Readonly<Record<PointId, string>> = {
  A: 'личность (день рождения)',
  B: 'таланты (месяц рождения)',
  C: 'материальная карма (год рождения)',
  D: 'кармическая задача (нижняя точка)',
  E: 'центр, зона комфорта',
  F: 'род отца, ценности',
  G: 'род матери, ценности',
  H: 'род отца, действия',
  I: 'род матери, действия',
  sky: 'линия Неба (духовное для себя)',
  earth: 'линия Земли (материальное для себя)',
  male: 'мужской род',
  female: 'женский род',
  purposePersonal: 'личное предназначение',
  purposeSocial: 'социальное предназначение',
  purposeSpiritual: 'духовное предназначение',
  purposePlanetary: 'планетарное предназначение',
  talent1: 'таланты, первая точка',
  talent2: 'таланты, вторая точка',
  parent1: 'детско-родительский канал, первая точка',
  parent2: 'детско-родительский канал, вторая точка',
  tail1: 'кармический хвост, первая точка',
  tail2: 'кармический хвост, вторая точка',
  materialKarma: 'материальная карма',
  wealthCross: 'пересечение денег и отношений',
  relationsCenter: 'центр отношений',
  moneyCenter: 'центр финансов',
};

/** Точки, у которых в промпт идёт и подробное описание аркана. */
const CORE_POINTS: ReadonlySet<PointId> = new Set(['A', 'B', 'C', 'D', 'E']);

export function describePoint(
  id: PointId,
  number: number,
  opts: { withDescription?: boolean; label?: string } = {},
): string {
  const a = getMatrixArcana(number);
  const base = `${id} — ${opts.label ?? POINT_LABELS[id]}: ${a.number} ${a.name_ru}. Плюсы: ${a.keywords_plus.join(', ')}. Минусы: ${a.keywords_minus.join(', ')}.`;
  return opts.withDescription ? `${base} ${a.description}` : base;
}

export function describeMatrix(matrix: Matrix | CompatMatrix['points']): string {
  return POINT_IDS.map((id) => describePoint(id, matrix[id], { withDescription: CORE_POINTS.has(id) })).join(
    '\n',
  );
}
