import { m, useReducedMotion } from 'framer-motion';
import { cx } from '../lib/cx';

export interface LoadingOrbProps {
  /** Подпись под орбом: «тасуем колоду», «считаем небо». */
  label?: string;
  size?: number;
  className?: string;
}

/** Ожидание: светящийся орб дышит, по орбите ходит искра. */
export function LoadingOrb({ label, size = 120, className }: LoadingOrbProps) {
  const reduce = useReducedMotion();
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx('flex flex-col items-center gap-3', className)}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <m.div
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, #FFFDF7 0%, #FBF6EC 22%, #F0C9D3 48%, #D6A0AE55 66%, transparent 72%)',
            filter: 'blur(1px)',
          }}
          animate={reduce ? undefined : { scale: [0.94, 1.04, 0.94], opacity: [0.85, 1, 0.85] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        />
        <div
          aria-hidden
          className="absolute inset-[6%] rounded-full border border-[#E3C27A99]"
          style={{ boxShadow: '0 0 16px #E3C27A55' }}
        />
        <m.div
          aria-hidden
          className="absolute inset-0"
          animate={reduce ? undefined : { rotate: 360 }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
        >
          <span
            className="absolute top-[3%] left-1/2 block size-2 -translate-x-1/2 rounded-full bg-[#F2CF74]"
            style={{ boxShadow: '0 0 10px 3px #F2CF74aa' }}
          />
        </m.div>
      </div>
      {label && <div className="caps caps-on-art">{label}</div>}
      {!label && <span className="sr-only">Загрузка</span>}
    </div>
  );
}
