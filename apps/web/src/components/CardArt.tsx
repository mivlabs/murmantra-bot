import { getCard, getCardArt } from '@ezokot/core/browser';
import { useState, type CSSProperties } from 'react';
import { cx } from '../lib/cx';
import { toRoman } from '../lib/roman';

export interface CardArtProps {
  /** id карты колоды (`major-17-star`) или `back` для рубашки. */
  cardId: string;
  reversed?: boolean;
  /** Свой файл арта вместо манифеста (арканы матрицы с другой нумерацией). */
  src?: string;
  /** Подпись для скринридера; по умолчанию название карты. Пустая строка: декор. */
  alt?: string;
  className?: string;
  style?: CSSProperties;
}

export const CARD_BACK = '/assets/arcana/back.webp';

/** Название, римская цифра и ключевые слова карты по положению; незнакомый id → пустые строки. */
export function cardInfo(
  cardId: string,
  reversed = false,
): { name: string; roman: string; keywords: string[] } {
  try {
    const card = getCard(cardId);
    return {
      name: card.name_ru,
      roman: card.arcana === 'major' ? toRoman(card.rank) : '',
      keywords: [...(reversed ? card.keywords_reversed : card.keywords_upright)],
    };
  } catch {
    return { name: '', roman: '', keywords: [] };
  }
}

/**
 * Карта колоды: линогравюра на прозрачном фоне (видна бумага листка), 2:3. Перевёрнутая карта
 * рисуется вверх ногами. Файл не загрузился: рамка с номером и названием, раскладка не прыгает.
 */
export function CardArt({ cardId, reversed = false, src, alt, className, style }: CardArtProps) {
  const path = src ?? (cardId === 'back' ? CARD_BACK : getCardArt(cardId)?.path);
  const { name, roman } = cardId === 'back' ? { name: 'Рубашка', roman: '' } : cardInfo(cardId);
  const [failed, setFailed] = useState(false);
  const label = alt ?? `Карта «${name}»${reversed ? ', перевёрнутая' : ''}`;

  if (!path || failed) {
    return (
      <div
        role={label ? 'img' : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
        className={cx(
          'flex aspect-[2/3] flex-col items-center justify-center gap-1 border border-ink bg-field p-2 text-center',
          className,
        )}
        style={style}
      >
        <span className="label">{roman}</span>
        <span className="font-serif text-[15px] leading-[18px]">{name}</span>
      </div>
    );
  }
  return (
    <img
      src={path}
      alt={label}
      width={600}
      height={900}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={cx('block aspect-[2/3] h-auto select-none', reversed && 'rotate-180', className)}
      style={style}
    />
  );
}
