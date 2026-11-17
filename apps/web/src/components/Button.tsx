import type { ComponentPropsWithoutRef, MouseEvent } from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';
import { Star } from './marks';

export type ButtonVariant = 'primary' | 'secondary' | 'text';

export interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  /** primary: чёрная пилюля 56; secondary: контур 52; text: просто капс 48. */
  variant?: ButtonVariant;
  /** Идёт запрос: кнопка неактивна, вместо текста точки. */
  loading?: boolean;
  /**
   * Что стоит за чертой справа (только primary): число звёзд или подпись («бесплатно»,
   * «из запаса»). Цена всегда с сервера или из каталога для показа.
   */
  price?: number | string;
}

const base =
  'relative flex w-full min-w-0 shrink-0 cursor-pointer select-none items-center justify-center ' +
  'font-sans font-semibold uppercase tracking-[0.12em] transition-[background-color,opacity,transform] ' +
  'duration-150 disabled:cursor-default';

const variants: Record<ButtonVariant, string> = {
  primary:
    'h-14 rounded-[28px] border-0 bg-ink text-[13px] text-paper active:bg-press ' +
    'disabled:bg-off disabled:text-off-text',
  secondary:
    'h-[52px] rounded-[26px] border-[1.5px] border-ink bg-transparent px-5 text-[13px] text-ink ' +
    'active:bg-field disabled:border-off-text disabled:text-off-text',
  text: 'h-12 border-0 bg-transparent text-[12px] text-ink active:opacity-60 disabled:text-off-text',
};

export function Button({
  variant = 'primary',
  loading = false,
  price,
  className,
  children,
  disabled,
  onClick,
  type = 'button',
  ...rest
}: ButtonProps) {
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    haptic.tap();
    onClick?.(e);
  };
  const withPrice = variant === 'primary' && price !== undefined && !loading;
  return (
    <button
      type={type}
      className={cx(base, variants[variant], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={handleClick}
      {...rest}
    >
      {loading ? (
        <span className="tracking-[0.5em]" aria-label="Загрузка">
          ···
        </span>
      ) : withPrice ? (
        <>
          <span className="min-w-0 flex-1 truncate pl-5 text-center">{children}</span>
          <span aria-hidden className="h-6 w-px bg-paper/35" />
          <span className="inline-flex items-baseline gap-[5px] pr-6 pl-5 text-[15px] tracking-normal whitespace-nowrap normal-case tabular-nums">
            {typeof price === 'number' ? (
              <>
                <span aria-label={`${price} звёзд Telegram`}>{price}</span>
                <Star size={12} />
              </>
            ) : (
              <span className="text-[11px] tracking-[0.08em] uppercase">{price}</span>
            )}
          </span>
        </>
      ) : (
        <span className="min-w-0 truncate px-5">{children}</span>
      )}
    </button>
  );
}
