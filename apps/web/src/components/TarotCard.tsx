import { m, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';
import { CardArt } from './CardArt';

export interface TarotCardProps {
  /** Карта, которую вытянул сервер. null: пока только рубашка. */
  card: { cardId: string; reversed: boolean } | null;
  /** true: лицом вверх. Переворот случится, только когда есть `card`. */
  flipped: boolean;
  /** Сразу лицом вверх, без анимации и haptic (повторное открытие). */
  instant?: boolean;
  /** Переворот закончился (или карта показана сразу). */
  onRevealed?: () => void;
  /** Пауза перед переворотом, с (карта уже известна при монтировании). */
  delay?: number;
  className?: string;
}

/** Длительность переворота, с. */
const FLIP_S = 0.7;
const FLIP_EASE = [0.3, 1.2, 0.5, 1] as const;

const faceStyle = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' } as const;

/**
 * Карта расклада: рубашка → переворот по оси Y. Анимируются только `transform` (композитор),
 * размер задан через aspect-ratio, поэтому переворот не сдвигает соседей. Haptic в момент,
 * когда карта встаёт ребром. Перевёрнутая карта рисуется повёрнутой на 180°.
 */
export function TarotCard({
  card,
  flipped,
  instant = false,
  onRevealed,
  delay = 0,
  className,
}: TarotCardProps) {
  const reduce = useReducedMotion() ?? false;
  const faceUp = flipped && card !== null;
  const animate = faceUp && !instant && !reduce;
  const revealedRef = useRef(onRevealed);
  revealedRef.current = onRevealed;

  useEffect(() => {
    if (!faceUp) return;
    if (!animate) {
      revealedRef.current?.();
      return;
    }
    const mid = setTimeout(() => haptic.heavy(), (delay + FLIP_S / 2.4) * 1000);
    const end = setTimeout(() => revealedRef.current?.(), (delay + FLIP_S) * 1000);
    return () => {
      clearTimeout(mid);
      clearTimeout(end);
    };
  }, [faceUp, animate, delay]);

  return (
    <div className={cx('relative aspect-[2/3]', className)} style={{ perspective: 1100 }}>
      <m.div
        className="relative size-full will-change-transform"
        style={{ transformStyle: 'preserve-3d' }}
        // Лицом вверх сразу только при instant; иначе стартуем с рубашки, даже если карта уже есть.
        initial={instant || reduce ? false : { rotateY: 0 }}
        animate={{ rotateY: faceUp ? 180 : 0 }}
        transition={animate ? { duration: FLIP_S, ease: FLIP_EASE, delay } : { duration: 0 }}
      >
        <div aria-hidden className="absolute inset-0" style={faceStyle}>
          <CardArt cardId="back" alt="" className="size-full" />
        </div>
        <div
          aria-hidden={!faceUp}
          className="absolute inset-0"
          style={{ ...faceStyle, transform: 'rotateY(180deg)' }}
        >
          {card && <CardArt cardId={card.cardId} reversed={card.reversed} className="size-full" />}
        </div>
      </m.div>
    </div>
  );
}
