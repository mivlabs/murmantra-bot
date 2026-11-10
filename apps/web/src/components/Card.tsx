import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cx } from '../lib/cx';

export interface CardProps extends ComponentPropsWithoutRef<'section'> {
  /** dashed: пунктир (по умолчанию), solid: сплошная рамка для форм и списков. */
  variant?: 'dashed' | 'solid';
  /** Подпись капсом охрой над текстом: «толкование», «совет». */
  label?: ReactNode;
}

/** Бумажная карточка: тёплая бумага с blur, пунктирная рамка, охристый полутон. */
export function Card({ variant = 'dashed', label, className, children, ...rest }: CardProps) {
  return (
    <section
      className={cx(
        'paper-card px-4 py-[15px] text-ink',
        variant === 'solid' && 'paper-card-solid',
        className,
      )}
      {...rest}
    >
      {label && <div className="caps mb-1.5 text-gold-text">{label}</div>}
      {children}
    </section>
  );
}
