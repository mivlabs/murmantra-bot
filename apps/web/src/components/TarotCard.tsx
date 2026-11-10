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
  /** Тап по рубашке (например, «вытянуть»). Без него рубашка не кнопка. */
  onTapBack?: () => void;
  /** Подпись для кнопки-рубашки. */
  backLabel?: string;
  /** Переворот закончился (или карта показана сразу). */
  onRevealed?: () => void;
  /** Пауза перед переворотом, с (карта уже известна при монтировании). */
  delay?: number;
  className?: string;
}

/** Длительность переворота, с. Пружинящая кривая как `.tc` в концепте. */
const FLIP_S = 0.9;
const FLIP_EASE = [0.3, 1.35, 0.5, 1] as const;

const faceStyle = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' } as const;

/**
 * Карта таро: рубашка → 3D-переворот по оси Y с бликом. Анимируются только `transform` и
 * `opacity` (композитор, без перерасчёта раскладки), размер задан заранее через aspect-ratio,
 * поэтому переворот не сдвигает соседей. Haptic `impactOccurred('medium')` в момент, когда карта
 * встаёт ребром и показывает лицо. Перевёрнутая карта рисуется повёрнутой на 180°.
 */
export function TarotCard({
  card,
  flipped,
  instant = false,
  onTapBack,
  backLabel = 'Вытянуть карту',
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
    // Середина переворота: карта ребром, дальше видно лицо.
    const mid = setTimeout(() => haptic.heavy(), (delay + FLIP_S / 2.4) * 1000);
    const end = setTimeout(() => revealedRef.current?.(), (delay + FLIP_S) * 1000);
    return () => {
      clearTimeout(mid);
      clearTimeout(end);
    };
  }, [faceUp, animate, delay]);

  const back = (
    <div
      className="absolute inset-0 grid place-items-center overflow-hidden rounded-[10px] border border-gold shadow-card-art"
      style={{
        ...faceStyle,
        backgroundImage:
          'radial-gradient(#A8823F40 1px, transparent 1.3px), radial-gradient(circle, #FFFFFF, #F3EDE3 75%)',
        backgroundSize: '9px 9px, 100% 100%',
      }}
    >
      <div aria-hidden className="absolute inset-[7%] rounded-[7px] border border-gold/40" />
      <div aria-hidden className="absolute inset-[22%_18%] rounded-full border border-gold/30" />
      <span
        aria-hidden
        className="font-display text-[clamp(30px,26cqw,60px)] font-bold text-gold italic [text-shadow:0_0_14px_#A8823F]"
      >
        ✦
      </span>
    </div>
  );

  return (
    <div
      className={cx('relative aspect-[2/3] [container-type:inline-size]', className)}
      style={{ perspective: 1100 }}
    >
      <m.div
        className="relative size-full will-change-transform"
        style={{ transformStyle: 'preserve-3d' }}
        // Лицом вверх сразу только при instant; иначе стартуем с рубашки, даже если карта уже есть.
        initial={instant || reduce ? false : { rotateY: 0, scale: 1 }}
        animate={{ rotateY: faceUp ? 180 : 0, scale: animate ? [1, 1.06, 1] : 1 }}
        transition={animate ? { duration: FLIP_S, ease: FLIP_EASE, delay } : { duration: 0 }}
      >
        {onTapBack && !faceUp ? (
          <button
            type="button"
            aria-label={backLabel}
            className="absolute inset-0 cursor-pointer rounded-[10px] border-0 bg-transparent p-0"
            style={faceStyle}
            onClick={() => {
              haptic.tap();
              onTapBack();
            }}
          >
            {back}
          </button>
        ) : (
          <div aria-hidden={faceUp} className="absolute inset-0" style={faceStyle}>
            {back}
          </div>
        )}
        <div
          aria-hidden={!faceUp}
          className="absolute inset-0 overflow-hidden rounded-[10px]"
          style={{ ...faceStyle, transform: 'rotateY(180deg)' }}
        >
          {card && (
            <CardArt cardId={card.cardId} reversed={card.reversed} caption className="size-full" />
          )}
          {animate && (
            <m.div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 -left-[60%] w-[60%] bg-[linear-gradient(100deg,transparent,rgb(255_248_236/0.75),transparent)] mix-blend-screen"
              initial={{ x: '0%', opacity: 0 }}
              animate={{ x: '330%', opacity: [0, 1, 0] }}
              transition={{ delay: delay + FLIP_S * 0.55, duration: 0.85, ease: 'easeOut' }}
            />
          )}
        </div>
      </m.div>
    </div>
  );
}
