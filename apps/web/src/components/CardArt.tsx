// Глубокий импорт: корень @ezokot/core тянет node:crypto (tarot/rng), в браузере его нет.
import { getCardArt } from '@ezokot/core/src/tarot/art';
import { getCard } from '@ezokot/core/src/tarot/deck';
import { useState } from 'react';
import { cx } from '../lib/cx';
import { toRoman } from '../lib/roman';

export interface CardArtProps {
  cardId: string;
  reversed?: boolean;
  /** Подпись под артом: римская цифра и название, как на лицевой стороне в концепте. */
  caption?: boolean;
  /** Только для /dev/kit: показать плейсхолдер даже при наличии арта. */
  forcePlaceholder?: boolean;
  className?: string;
}

function cardInfo(cardId: string): { name: string; roman: string } {
  try {
    const card = getCard(cardId);
    return { name: card.name_ru, roman: card.arcana === 'major' ? toRoman(card.rank) : '' };
  } catch {
    return { name: '', roman: '' };
  }
}

/**
 * Арт карты по манифесту `@ezokot/core` (`/assets/arcana/<cardId>.webp`). Файл грузим всегда:
 * появился → картинка, нет или не загрузился → плейсхолдер в стиле бренда. Так новые арты
 * подкладываются в `public/assets/arcana/` без правок кода.
 */
export function CardArt({
  cardId,
  reversed = false,
  caption = false,
  forcePlaceholder = false,
  className,
}: CardArtProps) {
  const art = getCardArt(cardId);
  const { name, roman } = cardInfo(cardId);
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading');
  const showImage = !!art && !forcePlaceholder && state !== 'failed';
  const label = `${name || 'Карта'}${reversed ? ', перевёрнутая' : ''}`;

  return (
    <figure
      role="img"
      aria-label={label}
      className={cx(
        'relative m-0 flex aspect-[2/3] flex-col [container-type:inline-size] overflow-hidden rounded-[10px] border border-gold bg-paper-2 shadow-card-art',
        className,
      )}
    >
      <div className="relative min-h-0 flex-1">
        {(!showImage || state !== 'ok') && (
          <Placeholder name={caption ? '' : name} roman={caption ? '' : roman} />
        )}
        {showImage && (
          <img
            src={art.path}
            alt=""
            decoding="async"
            draggable={false}
            onLoad={() => setState('ok')}
            onError={() => setState('failed')}
            className={cx(
              'absolute inset-0 size-full object-cover transition-opacity duration-500 select-none',
              state === 'ok' ? 'opacity-100' : 'opacity-0',
              reversed && 'rotate-180',
            )}
          />
        )}
      </div>
      {caption && (
        <figcaption className="border-t border-line px-1 pt-[5px] pb-1.5 text-center">
          <div className="font-mono text-[9px] font-semibold tracking-[0.12em] text-ink-soft">
            {roman}
          </div>
          <div className="font-display text-[15px] leading-none font-bold text-ink italic">
            {name}
            {reversed && ' ↺'}
          </div>
        </figcaption>
      )}
    </figure>
  );
}

/** Нет арта: бумага с полутоном, тонкая аура, римская цифра и название (если нет подписи снизу). */
function Placeholder({ name, roman }: { name: string; roman: string }) {
  return (
    <div
      aria-hidden
      className="absolute inset-0 flex flex-col items-center justify-between px-2 py-[10%] text-center"
      style={{
        backgroundImage:
          'radial-gradient(#A8823F40 1px, transparent 1.3px), radial-gradient(circle, #FFFFFF, #F3EDE3 75%)',
        backgroundSize: '9px 9px, 100% 100%',
      }}
    >
      <div className="font-mono text-[11px] font-semibold tracking-[0.14em] text-gold-text">
        {roman}
      </div>
      <div className="relative grid aspect-square w-[62%] place-items-center">
        <div className="absolute inset-0 rounded-full border border-gold/60" />
        <div className="absolute inset-[16%] rounded-full border border-gold/40" />
        <div className="absolute inset-[32%] rounded-full bg-[radial-gradient(circle,#F6D9DF,transparent_70%)]" />
        <span className="relative font-display text-[28px] font-bold text-gold italic [text-shadow:0_0_14px_#A8823F]">
          ✦
        </span>
      </div>
      <div className="font-display text-[clamp(14px,9cqw,24px)] leading-none font-bold text-ink italic">
        {name}
      </div>
    </div>
  );
}
