import { m, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { cx } from '../lib/cx';

export interface AuraProps {
  /** Диаметр внешнего кольца, px. */
  size?: number;
  /** Сколько колец. */
  rings?: number;
  /** Что в центре: маскот, карта, орб. */
  children?: ReactNode;
  className?: string;
}

/**
 * Концентрическая аура как на арте: тонкие золотые кольца с тёплым свечением и розовый ореол
 * в центре. Кольца по очереди «дышат».
 */
export function Aura({ size = 240, rings = 3, children, className }: AuraProps) {
  const reduce = useReducedMotion();
  return (
    <div
      className={cx('relative grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <div
        aria-hidden
        className="absolute inset-[18%] rounded-full blur-2xl"
        style={{
          background: 'radial-gradient(circle, #F6D9DFcc 0%, #D6A0AE66 45%, transparent 72%)',
        }}
      />
      {Array.from({ length: rings }, (_, i) => {
        const inset = `${(i * 34) / rings}%`;
        return (
          <m.div
            key={i}
            aria-hidden
            className="absolute rounded-full border border-[#E3C27A]"
            style={{
              inset,
              boxShadow: '0 0 10px #E3C27A66, inset 0 0 10px #E3C27A33',
            }}
            initial={{ opacity: 0.5, scale: 1 }}
            animate={
              reduce ? undefined : { opacity: [0.35, 0.9, 0.35], scale: [0.985, 1.015, 0.985] }
            }
            transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut', delay: i * 0.7 }}
          />
        );
      })}
      <div className="relative">{children}</div>
    </div>
  );
}
