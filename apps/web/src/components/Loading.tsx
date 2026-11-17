import { m, useReducedMotion } from 'framer-motion';
import { cx } from '../lib/cx';
import { Spark } from './marks';

export interface LoadingProps {
  /** Подпись под искрой: «тасуем колоду», «считаем небо». */
  label?: string;
  className?: string;
}

/** Ожидание: искра медленно поворачивается и «дышит», под ней подпись капсом. */
export function Loading({ label, className }: LoadingProps) {
  const reduce = useReducedMotion();
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx('flex flex-col items-center gap-3', className)}
    >
      <m.div
        aria-hidden
        animate={reduce ? undefined : { rotate: [0, 90], scale: [1, 0.72, 1] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Spark size={28} />
      </m.div>
      {label ? <div className="label">{label}</div> : <span className="sr-only">Загрузка</span>}
    </div>
  );
}

/** Загрузка на весь экран (пока грузится экран или первый запрос). */
export function LoadingFill({ label }: { label?: string }) {
  return (
    <div className="flex flex-1 items-center justify-center py-16">
      <Loading label={label} />
    </div>
  );
}
