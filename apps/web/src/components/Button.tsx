import type { ComponentPropsWithoutRef, MouseEvent, ReactNode } from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';

export type ButtonVariant = 'primary' | 'secondary' | 'premium';

export interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  /** Идёт запрос: кнопка неактивна, вместо текста точки. */
  loading?: boolean;
  /** Справа от текста: цена, значок. */
  trailing?: ReactNode;
}

const base =
  'relative inline-flex w-full min-w-0 cursor-pointer select-none items-center justify-center gap-2 ' +
  'rounded-full border font-body font-extrabold leading-tight transition-[transform,box-shadow,opacity] ' +
  'duration-200 active:scale-[0.98] disabled:cursor-default disabled:opacity-55 disabled:active:scale-100';

const variants: Record<ButtonVariant, string> = {
  // Тёмная сливовая пилюля с розовым свечением.
  primary: 'border-ink bg-ink text-paper shadow-glow',
  // Бумажная полупрозрачная с тонкой рамкой.
  secondary: 'border-line bg-[#FAF5EAE6] text-ink backdrop-blur-[8px]',
  // Хорар: та же слива, золотая рамка, тёплое свечение и блик.
  premium:
    'overflow-hidden border-gold bg-ink text-cream ' +
    'shadow-[0_0_0_4px_rgb(156_122_60/0.14),0_8px_36px_-6px_rgb(227_194_122/0.55)]',
};

const sizes = { md: 'px-[18px] py-[15px] text-base', lg: 'p-[18px] text-lg' };

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  trailing,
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
  return (
    <button
      type={type}
      className={cx(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={handleClick}
      {...rest}
    >
      {variant === 'premium' && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 animate-[shine_3.6s_ease-in-out_infinite] bg-[linear-gradient(100deg,transparent,rgb(227_194_122/0.35),transparent)]"
        />
      )}
      {loading ? (
        <span className="tracking-[0.3em]" aria-label="Загрузка">
          ···
        </span>
      ) : (
        <>
          <span className="truncate">{children}</span>
          {trailing}
        </>
      )}
    </button>
  );
}
