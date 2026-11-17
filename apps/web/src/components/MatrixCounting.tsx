import { m, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { cx } from '../lib/cx';

const LABELS = ['считаем матрицу', 'складываем арканы', 'сверяем с датой'];
// Вершины восьмиконечной звезды матрицы (два квадрата) в координатах viewBox 0..200.
const R = 82;
const VERTICES = Array.from({ length: 8 }, (_, i) => {
  const a = ((i * 45 - 90) * Math.PI) / 180;
  return { x: 100 + R * Math.cos(a), y: 100 + R * Math.sin(a) };
});

const rnd = () => 1 + Math.floor(Math.random() * 22);

export interface MatrixCountingProps {
  className?: string;
}

/**
 * Ожидание портрета: восьмиконечная звезда матрицы чернилами, в вершинах перебираются номера
 * арканов. Номера декоративные (aria-hidden): считает сервер.
 */
export function MatrixCounting({ className }: MatrixCountingProps) {
  const reduce = useReducedMotion();
  const [nums, setNums] = useState(() => VERTICES.map(rnd));
  const [label, setLabel] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setNums((prev) => prev.map((n, i) => (i % 2 ? rnd() : n))), 380);
    const t2 = setInterval(() => setNums((prev) => prev.map((n, i) => (i % 2 ? n : rnd()))), 520);
    return () => {
      clearInterval(t);
      clearInterval(t2);
    };
  }, [reduce]);

  useEffect(() => {
    const t = setInterval(() => setLabel((l) => (l + 1) % LABELS.length), 2200);
    return () => clearInterval(t);
  }, []);

  return (
    <div role="status" className={cx('flex flex-col items-center gap-4', className)}>
      <m.svg
        aria-hidden
        viewBox="0 0 200 200"
        className="size-[220px] text-ink"
        // Покачивание, а не полный оборот: номера в вершинах не переворачиваются.
        animate={reduce ? undefined : { rotate: [-6, 6, -6] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
      >
        <g fill="none" stroke="currentColor" strokeWidth="1.3">
          <rect x="42" y="42" width="116" height="116" />
          <rect x="42" y="42" width="116" height="116" transform="rotate(45 100 100)" />
          <circle cx="100" cy="100" r="62" strokeDasharray="1.5 4" strokeLinecap="round" />
        </g>
        <path
          d="M100 78C101.2 92 108 98.8 122 100C108 101.2 101.2 108 100 122C98.8 108 92 101.2 78 100C92 98.8 98.8 92 100 78Z"
          fill="var(--blue)"
        />
        {VERTICES.map((v, i) => (
          <g key={i}>
            <circle cx={v.x} cy={v.y} r="13" fill="var(--paper)" stroke="currentColor" strokeWidth="1.3" />
            <text
              x={v.x}
              y={v.y + 5}
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill="currentColor"
              fontFamily="'Old Standard TT', Georgia, serif"
            >
              {nums[i]}
            </text>
          </g>
        ))}
      </m.svg>
      <div className="label" aria-live="polite">
        {LABELS[label]}
      </div>
    </div>
  );
}
