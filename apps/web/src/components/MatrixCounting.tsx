import { m, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { cx } from '../lib/cx';
import { Mascot } from './Mascot';

const LABELS = ['считаем матрицу', 'складываем арканы', 'ищем твои энергии'];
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
 * Ожидание портрета: восьмиконечная звезда матрицы мягко покачивается, в вершинах перебираются
 * номера арканов, в центре кот в ауре. Номера декоративные (aria-hidden): считает сервер.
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
    <div role="status" className={cx('flex flex-col items-center gap-3', className)}>
      <div className="relative size-[220px]">
        <div
          aria-hidden
          className="absolute inset-[18%] rounded-full"
          style={{
            background:
              'radial-gradient(circle, #FFFDF7 0%, #FBF6EC 30%, #F0C9D3 58%, transparent 72%)',
          }}
        />
        <m.svg
          aria-hidden
          viewBox="0 0 200 200"
          className="absolute inset-0 size-full"
          style={{ filter: 'drop-shadow(0 0 6px #E3C27A88)' }}
          // Покачивание, а не полный оборот: номера в вершинах не переворачиваются.
          animate={reduce ? undefined : { rotate: [-9, 9, -9] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect
            x="42"
            y="42"
            width="116"
            height="116"
            fill="none"
            stroke="#E3C27A"
            strokeWidth="1.2"
          />
          <rect
            x="42"
            y="42"
            width="116"
            height="116"
            fill="none"
            stroke="#E3C27A"
            strokeWidth="1.2"
            transform="rotate(45 100 100)"
          />
          <circle cx="100" cy="100" r="62" fill="none" stroke="#E3C27A88" strokeDasharray="3 3" />
          {VERTICES.map((v, i) => (
            <g key={i}>
              <circle cx={v.x} cy={v.y} r="13" fill="#FBF6EC" stroke="#9C7A3C" strokeWidth="1" />
              <text
                x={v.x}
                y={v.y + 5}
                textAnchor="middle"
                fontSize="14"
                fontStyle="italic"
                fontWeight="700"
                fill="#7A5E2C"
                fontFamily="Cormorant Garamond, Georgia, serif"
              >
                {nums[i]}
              </text>
            </g>
          ))}
        </m.svg>
        <m.div
          aria-hidden
          className="absolute inset-[31%] overflow-hidden rounded-full border border-gold"
          animate={reduce ? undefined : { scale: [0.96, 1.03, 0.96] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Mascot variant="face" className="size-full" />
        </m.div>
      </div>
      <div className="caps caps-on-art" aria-live="polite">
        {LABELS[label]}
      </div>
    </div>
  );
}
