import { cx } from '../lib/cx';

export type PriceTone = 'gold' | 'rose' | 'lilac';

export interface PriceTagProps {
  /** Цена в Telegram Stars. 0 → «бесплатно». Цену всегда берём с сервера. */
  stars: number;
  tone?: PriceTone;
  /** pill: плашка в углу плитки; inline: крупная цена в варианте выбора. */
  size?: 'pill' | 'inline';
  className?: string;
}

const tones: Record<PriceTone, string> = {
  gold: 'text-gold-text border-line',
  rose: 'text-rose-text border-rose/40',
  lilac: 'text-lilac-text border-lilac/40',
};

/** Цена в звёздах: «25 ★». */
export function PriceTag({ stars, tone = 'gold', size = 'pill', className }: PriceTagProps) {
  const free = stars <= 0;
  const label = free ? 'бесплатно' : `${stars} ★`;
  const aria = free ? 'бесплатно' : `${stars} звёзд Telegram`;
  return (
    <span
      aria-label={aria}
      className={cx(
        'font-mono font-semibold whitespace-nowrap',
        size === 'pill'
          ? 'inline-block rounded-[7px] border px-[7px] py-0.5 text-[10.5px] tracking-[0.08em] uppercase'
          : 'text-base',
        size === 'pill' ? tones[tone] : 'text-ink',
        className,
      )}
    >
      {label}
    </span>
  );
}
