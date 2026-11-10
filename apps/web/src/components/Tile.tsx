import type { ReactNode } from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';

export interface TileProps {
  /** Значок в круге слева (символ шрифта, не эмодзи). */
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Плашка в правом верхнем углу: цена, «бесплатно», «открыта». */
  pill?: ReactNode;
  onClick: () => void;
  /** Идёт действие по плитке (запрос, оплата): вместо плашки индикатор, повторный тап не проходит. */
  busy?: boolean;
  className?: string;
}

/** Плитка главной (`.tile.card` концепта): бумажная карточка-кнопка со значком и плашкой. */
export function Tile({ icon, title, subtitle, pill, onClick, busy = false, className }: TileProps) {
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      onClick={() => {
        if (busy) return;
        haptic.tap();
        onClick();
      }}
      className={cx(
        'paper-card grid w-full cursor-pointer grid-cols-[52px_1fr] items-center gap-3 px-4 py-[15px] text-left text-ink transition-transform duration-200 active:scale-[0.99]',
        className,
      )}
    >
      <span
        aria-hidden
        className="grid size-[52px] place-items-center rounded-full border border-line text-xl text-gold"
        style={{ background: 'radial-gradient(circle, #D6A0AE33, #F3EDE300 70%)' }}
      >
        {icon}
      </span>
      <span className={cx('min-w-0', pill || busy ? 'pr-16' : undefined)}>
        <span className="block font-display text-[25px] leading-none font-bold italic">
          {title}
        </span>
        {subtitle && <span className="mt-[3px] block text-[13px] text-ink-soft">{subtitle}</span>}
      </span>
      {busy ? (
        <span className="absolute top-[11px] right-[11px]">
          <Pill>
            <span className="tracking-[0.3em]" aria-label="Загрузка">
              ···
            </span>
          </Pill>
        </span>
      ) : (
        pill && <span className="absolute top-[11px] right-[11px]">{pill}</span>
      )}
    </button>
  );
}

/** Плашка-подпись в стиле PriceTag для состояний без цены: «бесплатно», «открыта», «×2». */
export function Pill({
  children,
  tone = 'gold',
  className,
}: {
  children: ReactNode;
  tone?: 'gold' | 'rose' | 'lilac';
  className?: string;
}) {
  const tones = {
    gold: 'text-gold-text border-line',
    rose: 'text-rose-text border-rose/40',
    lilac: 'text-lilac-text border-lilac/40',
  };
  return (
    <span
      className={cx(
        'inline-block rounded-[7px] border px-[7px] py-0.5 font-mono text-[10.5px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
