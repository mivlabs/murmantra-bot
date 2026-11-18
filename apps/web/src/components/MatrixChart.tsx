import type { Matrix } from '@ezokot/core/browser';
import { m, useReducedMotion } from 'framer-motion';
import { cx } from '../lib/cx';
import {
  AGE_MARKS,
  AXES,
  CENTER,
  CHART_POINTS,
  SIZE,
  SQUARES,
  WEALTH_LABELS,
  WEALTH_LINE,
  type ChartPoint,
} from '../lib/matrixChart';

const SERIF = "'Old Standard TT', Georgia, serif";
const SANS = "'Libre Franklin', system-ui, sans-serif";

const FONT: Record<ChartPoint['tier'], number> = {
  center: 20,
  personal: 16,
  ancestral: 14,
  inner: 12,
  line: 10,
};

export interface MatrixChartProps {
  matrix: Matrix;
  className?: string;
  /** Проявлять кружки по очереди (первый показ). */
  animate?: boolean;
}

/**
 * Классическая схема матрицы судьбы: личный квадрат (ромб A-B-C-D), родовой квадрат, лучи зон,
 * линия денег и отношений, возраст у вершин. Тушь по бумаге, без цвета: центр залит тушью,
 * углы личного квадрата обведены толще. Числа приходят готовыми из `calcMatrix`.
 */
export function MatrixChart({ matrix, className, animate = false }: MatrixChartProps) {
  const reduce = useReducedMotion();
  const play = animate && !reduce;
  const summary = `Матрица: личность ${matrix.A}, таланты ${matrix.B}, материальная карма ${matrix.C}, задача ${matrix.D}, центр ${matrix.E}`;
  return (
    <svg
      role="img"
      aria-label={summary}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className={cx('block h-auto w-full text-ink', className)}
    >
      <g fill="none" stroke="currentColor">
        <circle
          cx={CENTER}
          cy={CENTER}
          r={SIZE / 2 - 34}
          strokeWidth="0.8"
          strokeDasharray="1.2 4"
          strokeLinecap="round"
          opacity="0.7"
        />
        {SQUARES.map((sq, i) => (
          <polygon
            key={i}
            points={sq.map((p) => `${p.x},${p.y}`).join(' ')}
            strokeWidth={i === 0 ? 1.6 : 1.1}
          />
        ))}
        {AXES.map(([p, q], i) => (
          <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} strokeWidth="0.7" opacity="0.55" />
        ))}
        <line
          x1={WEALTH_LINE[0].x}
          y1={WEALTH_LINE[0].y}
          x2={WEALTH_LINE[1].x}
          y2={WEALTH_LINE[1].y}
          strokeWidth="1.1"
        />
      </g>

      {AGE_MARKS.map((a) => (
        <text
          key={a.age}
          x={a.x}
          y={a.y + 4}
          textAnchor="middle"
          fontSize="11"
          fontFamily={SANS}
          fontWeight="600"
          letterSpacing="0.06em"
          fill="var(--grey)"
        >
          {a.age === 0 ? '0' : `${a.age}`}
        </text>
      ))}

      {/* Подписи линии благополучия: вдоль отрезка, снаружи от центра, мелко. */}
      {WEALTH_LABELS.map((l) => (
        <text
          key={l.text}
          x={l.x}
          y={l.y}
          transform={`rotate(-45 ${l.x} ${l.y})`}
          textAnchor="middle"
          fontSize="7.5"
          fontFamily={SANS}
          fontWeight="600"
          letterSpacing="0.06em"
          fill="var(--grey)"
        >
          {l.text}
        </text>
      ))}

      {CHART_POINTS.map((p, i) => {
        const filled = p.tier === 'center';
        return (
          <m.g
            key={p.id}
            initial={play ? { opacity: 0, scale: 0.6 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.05 + i * 0.035, duration: 0.3 }}
            style={{ transformOrigin: `${p.x}px ${p.y}px`, transformBox: 'view-box' }}
          >
            <circle
              cx={p.x}
              cy={p.y}
              r={p.r}
              fill={filled ? 'var(--ink)' : p.tier === 'personal' ? 'var(--field)' : 'var(--paper)'}
              stroke="currentColor"
              strokeWidth={p.tier === 'personal' ? 2.2 : p.tier === 'center' ? 0 : 1.1}
            />
            {filled && (
              <circle
                cx={p.x}
                cy={p.y}
                r={p.r + 4}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
              />
            )}
            <text
              x={p.x}
              y={p.y + FONT[p.tier] * 0.36}
              textAnchor="middle"
              fontSize={FONT[p.tier]}
              fontWeight="700"
              fontFamily={SERIF}
              fill={filled ? 'var(--paper)' : 'currentColor'}
            >
              {matrix[p.id]}
            </text>
          </m.g>
        );
      })}
    </svg>
  );
}
