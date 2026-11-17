import type { ReactNode } from 'react';
import { cx } from '../lib/cx';

/** Мелкая графика листка: звезда цены, искра, стрелки, значки неба. Всё рисуется чернилами. */

const STAR_D =
  'M12 2.8l2.75 5.9 6.45.8-4.75 4.45 1.25 6.4L12 17.2l-5.7 3.15 1.25-6.4L2.8 9.5l6.45-.8z';
const SPARK_D =
  'M12 1C12.6 8 16 11.4 23 12C16 12.6 12.6 16 12 23C11.4 16 8 12.6 1 12C8 11.4 11.4 8 12 1Z';

interface IconProps {
  size?: number;
  className?: string;
}

/** Звезда Telegram Stars рядом с ценой. */
export function Star({ size = 12, className }: IconProps) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cx('shrink-0', className)}
    >
      <path d={STAR_D} />
    </svg>
  );
}

/** Четырёхлучевая искра: закрывает расклад, отмечает загрузку. */
export function Spark({ size = 18, className }: IconProps) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cx('shrink-0', className)}
    >
      <path d={SPARK_D} />
    </svg>
  );
}

type ArrowDir = 'left' | 'up' | 'down' | 'right';
const ARROW_ROTATE: Record<ArrowDir, number> = { left: 0, up: 90, right: 180, down: 270 };

export function Arrow({ dir, size = 16, className }: IconProps & { dir: ArrowDir }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cx('shrink-0', className)}
      style={{ transform: `rotate(${ARROW_ROTATE[dir]}deg)` }}
    >
      <path d="M20 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </svg>
  );
}

/**
 * Луна по элонгации (0 новолуние, 180 полнолуние): чернилами залита тень, как на макете.
 * Растущая светится справа, убывающая слева.
 */
export function MoonIcon({ elongation, size = 16 }: { elongation: number; size?: number }) {
  const e = ((elongation % 360) + 360) % 360;
  const waxing = e < 180;
  const r = 6.2;
  const rx = Math.abs(Math.cos((e * Math.PI) / 180)) * r;
  const lit = (1 - Math.cos((e * Math.PI) / 180)) / 2;
  // Тень: «тёмная» половина диска плюс (серп) или минус (выпуклая луна) половина эллипса терминатора.
  const sweep = lit < 0.5 ? 0 : 1;
  const shadow =
    lit > 0.985
      ? null
      : lit < 0.015
        ? `M8 ${8 - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0 ${-2 * r}z`
        : `M8 ${8 - r}a${r} ${r} 0 0 0 0 ${2 * r}a${rx.toFixed(2)} ${r} 0 0 ${sweep} 0 ${-2 * r}z`;
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 16 16" className="shrink-0">
      <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeWidth={1.3} />
      {shadow && (
        <path
          d={shadow}
          fill="currentColor"
          transform={waxing ? undefined : 'translate(16 0) scale(-1 1)'}
        />
      )}
    </svg>
  );
}

export function SunIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      className="shrink-0"
    >
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.4 1.4M11.55 11.55l1.4 1.4M3.05 12.95l1.4-1.4M11.55 4.45l1.4-1.4" />
    </svg>
  );
}

/** Цена в звёздах: «25 ★». Цену всегда берём с сервера или из каталога для показа. */
export function Price({
  stars,
  size = 14,
  className,
}: {
  stars: number;
  /** Кегль цифр, px; звезда 0.8 от него. */
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-label={`${stars} звёзд Telegram`}
      className={cx(
        'inline-flex items-baseline gap-1 font-sans font-semibold whitespace-nowrap tabular-nums',
        className,
      )}
      style={{ fontSize: size, lineHeight: `${Math.round(size * 1.3)}px` }}
    >
      {stars}
      <Star size={Math.round(size * 0.8)} />
    </span>
  );
}

/** Ярлык в квадратных скобках: `[ 1 бесплатно ]`, кобальтом `[ выгоднее на 46 звёзд ]`. */
export function Tag({
  children,
  tone = 'ink',
  className,
}: {
  children: ReactNode;
  tone?: 'ink' | 'blue' | 'grey';
  className?: string;
}) {
  return (
    <span
      className={cx(
        'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase',
        tone === 'blue' && 'text-blue',
        tone === 'grey' && 'text-grey',
        className,
      )}
    >
      [ {children} ]
    </span>
  );
}

export type StampName =
  | 'yesno'
  | 'pair'
  | 'matrix'
  | 'portrait'
  | 'week'
  | 'year'
  | 'cards'
  | 'stars';

/** Штамп раздела (линогравюра 28 px) в строке прейскуранта. */
export function Stamp({ name, size = 28 }: { name: StampName; size?: number }) {
  return (
    <img
      src={`/assets/stamps/${name}.webp`}
      alt=""
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      className="shrink-0 select-none"
      style={{ width: size, height: size }}
    />
  );
}
