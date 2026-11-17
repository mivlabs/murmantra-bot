import type { StreamChart } from '@ezokot/contracts';
import { m, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import {
  aspectLines,
  houseMidpoint,
  PLANET_GLYPHS,
  PLANET_RU,
  polar,
  screenAngle,
  SIGN_GLYPHS,
  spreadAngles,
  type PlanetId,
} from '../lib/horary';
import { cx } from '../lib/cx';

/** Колесо печатается чернилами на бумаге; кобальтом отмечены сигнификаторы и главный аспект. */
const INK = '#17130F';
const PAPER = '#F2EDE3';
const FIELD = '#FBF8F1';
const BLUE = '#2B43D3';
const HAIR = 'rgba(23,19,15,0.35)';

// Радиусы в единицах viewBox (-112..112).
const R_OUTER = 106;
const R_SIGNS_IN = 84;
const R_SIGN_GLYPH = 95;
const R_INNER = 30;
const R_HOUSE_NUM = 38;
const R_PLANET = 62;
const PLANET_DOT = 9.5;
/** Минимальный угол между глифами планет: хорда 2·62·sin(Δ/2) ≥ 2·9.5 + зазор. */
const PLANET_MIN_GAP = 19.5;

const SYMBOL_FONT = '"Noto Sans Symbols 2","Segoe UI Symbol","DejaVu Sans",sans-serif';
const VS15 = '︎';
const NUM_FONT = "'Libre Franklin', 'Helvetica Neue', Arial, sans-serif";

export interface ChartWheelProps {
  chart: StreamChart;
  /** true: без анимации построения (открыли из истории). */
  instant?: boolean;
  className?: string;
}

/**
 * Карта неба на минуту вопроса: круг 12 знаков, куспиды домов по Региомонтану,
 * планеты септенера по долготам, оси ASC/MC, сходящиеся аспекты сигнификаторов (главный
 * подсвечен). ASC слева, знаки против часовой. Глифы в соединении разводятся по кругу, а
 * засечка на кольце знаков показывает настоящую долготу. Анимация: знаки → дома → планеты
 * прилетают из центра.
 */
export function ChartWheel({ chart, instant = false, className }: ChartWheelProps) {
  const reduce = useReducedMotion();
  const still = instant || reduce === true;
  const geo = useMemo(() => layout(chart), [chart]);
  const sigs = new Set<string>([chart.significators.querent, chart.significators.quesited]);

  const t = (delay: number) =>
    still ? { duration: 0 } : { duration: 0.6, ease: 'easeOut' as const, delay };
  const from = (v: Record<string, number>) => (still ? false : v);

  return (
    <svg
      viewBox="-112 -112 224 224"
      role="img"
      aria-label={ariaLabel(chart)}
      className={cx(
        'pointer-events-none mx-auto block aspect-square w-full max-w-[420px] overflow-visible',
        className,
      )}
      style={{ fontFamily: SYMBOL_FONT }}
    >
      {/* 1. Знаки */}
      <m.g
        initial={from({ opacity: 0, scale: 0.85, rotate: -20 })}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={t(0)}
      >
        <circle r={R_OUTER} fill="none" stroke={INK} strokeWidth={1.8} />
        <circle r={R_SIGNS_IN} fill="none" stroke={INK} strokeWidth={0.9} />
        {geo.signs.map((s) => (
          <g key={s.i}>
            <line
              x1={s.line[0].x}
              y1={s.line[0].y}
              x2={s.line[1].x}
              y2={s.line[1].y}
              stroke={HAIR}
            />
            <text x={s.glyph.x} y={s.glyph.y + 4} textAnchor="middle" fontSize={12} fill={INK}>
              {SIGN_GLYPHS[s.i]}
              {VS15}
            </text>
          </g>
        ))}
      </m.g>

      {/* 2. Дома и оси */}
      <m.g initial={from({ opacity: 0 })} animate={{ opacity: 1 }} transition={t(still ? 0 : 0.7)}>
        <circle r={R_INNER} fill={FIELD} stroke={INK} strokeWidth={0.9} />
        {geo.houses.map((h) => (
          <g key={h.n}>
            <line
              x1={h.line[0].x}
              y1={h.line[0].y}
              x2={h.line[1].x}
              y2={h.line[1].y}
              stroke={h.angular ? INK : HAIR}
              strokeWidth={h.angular ? 1.3 : 0.7}
            />
            <text
              x={h.num.x}
              y={h.num.y + 2.6}
              textAnchor="middle"
              fontSize={7.5}
              fill={h.n === chart.significators.quesited_house ? BLUE : INK}
              fontFamily={NUM_FONT}
              fontWeight={h.n === chart.significators.quesited_house ? 700 : 500}
            >
              {h.n}
            </text>
          </g>
        ))}
        {geo.axes.map((a) => (
          <text
            key={a.label}
            x={a.at.x}
            y={a.at.y + 2.2}
            textAnchor="middle"
            fontSize={6}
            fill={INK}
            fontFamily={NUM_FONT}
            fontWeight={600}
            letterSpacing=".06em"
          >
            {a.label}
          </text>
        ))}
      </m.g>

      {/* 3. Аспекты и планеты */}
      <m.g initial={from({ opacity: 0 })} animate={{ opacity: 1 }} transition={t(still ? 0 : 2.1)}>
        {geo.aspects.map((l) => (
          <line
            key={`${l.a}-${l.b}`}
            x1={l.from.x}
            y1={l.from.y}
            x2={l.to.x}
            y2={l.to.y}
            stroke={l.main ? BLUE : INK}
            strokeWidth={l.main ? 1.8 : 0.9}
            strokeDasharray={l.main ? undefined : '2 3'}
            strokeOpacity={l.main ? 1 : 0.6}
            data-main={l.main || undefined}
          />
        ))}
      </m.g>
      {geo.planets.map((p, i) => (
        <g key={p.id}>
          {/* засечка настоящей долготы на кольце знаков */}
          <m.line
            x1={p.tick[0].x}
            y1={p.tick[0].y}
            x2={p.tick[1].x}
            y2={p.tick[1].y}
            stroke={sigs.has(p.id) ? BLUE : INK}
            strokeWidth={1.2}
            initial={from({ opacity: 0 })}
            animate={{ opacity: 1 }}
            transition={t(still ? 0 : 1.4 + i * 0.12 + 0.5)}
          />
          <m.g
            initial={from({ x: 0, y: 0, opacity: 0, scale: 0.4 })}
            animate={{ x: p.at.x, y: p.at.y, opacity: 1, scale: 1 }}
            transition={
              still
                ? { duration: 0 }
                : { type: 'spring', stiffness: 90, damping: 14, delay: 1.4 + i * 0.12 }
            }
            data-planet={p.id}
          >
            {sigs.has(p.id) && (
              <circle
                r={PLANET_DOT + 3}
                fill="none"
                stroke={BLUE}
                strokeWidth={0.9}
              />
            )}
            <circle
              r={PLANET_DOT}
              fill={PAPER}
              stroke={sigs.has(p.id) ? BLUE : INK}
              strokeWidth={1.4}
            />
            <text
              y={4}
              textAnchor="middle"
              fontSize={11.5}
              fill={sigs.has(p.id) ? BLUE : INK}
            >
              {PLANET_GLYPHS[p.id]}
              {VS15}
            </text>
            {p.retrograde && (
              <text
                x={8.5}
                y={-6}
                fontSize={5.5}
                fill={INK}
                fontFamily={NUM_FONT}
              >
                R
              </text>
            )}
          </m.g>
        </g>
      ))}
    </svg>
  );
}

type Pt = { x: number; y: number };

interface Layout {
  signs: { i: number; line: [Pt, Pt]; glyph: Pt }[];
  houses: { n: number; line: [Pt, Pt]; num: Pt; angular: boolean }[];
  axes: { label: string; at: Pt }[];
  planets: { id: PlanetId; at: Pt; tick: [Pt, Pt]; retrograde: boolean }[];
  aspects: { a: PlanetId; b: PlanetId; main: boolean; from: Pt; to: Pt }[];
}

function layout(chart: StreamChart): Layout {
  const { asc } = chart;
  const ang = (lon: number) => screenAngle(lon, asc);
  const signs = SIGN_GLYPHS.map((_, i) => ({
    i,
    line: [polar(ang(i * 30), R_SIGNS_IN), polar(ang(i * 30), R_OUTER)] as [Pt, Pt],
    glyph: polar(ang(i * 30 + 15), R_SIGN_GLYPH),
  }));
  const houses = chart.cusps.map((c, k) => ({
    n: k + 1,
    line: [polar(ang(c), R_INNER), polar(ang(c), R_SIGNS_IN)] as [Pt, Pt],
    num: polar(ang(houseMidpoint(chart.cusps, k + 1)), R_HOUSE_NUM),
    angular: k % 3 === 0,
  }));
  // Подписи осей у кольца знаков, чуть в стороне от линии куспида.
  const axes = [
    { label: 'ASC', at: polar(ang(asc) - 7, R_SIGNS_IN - 7) },
    { label: 'MC', at: polar(ang(chart.mc) - 7, R_SIGNS_IN - 7) },
  ];
  const real = chart.planets.map((p) => ang(p.lon));
  const shown = spreadAngles(real, PLANET_MIN_GAP);
  const pos = new Map<PlanetId, Pt>();
  const planets = chart.planets.map((p, i) => {
    const at = polar(shown[i] ?? real[i] ?? 0, R_PLANET);
    pos.set(p.id, at);
    return {
      id: p.id,
      at,
      tick: [polar(real[i] ?? 0, R_SIGNS_IN), polar(real[i] ?? 0, R_SIGNS_IN - 5)] as [Pt, Pt],
      retrograde: p.retrograde,
    };
  });
  const aspects = aspectLines(chart).flatMap((l) => {
    const from = pos.get(l.a);
    const to = pos.get(l.b);
    return from && to ? [{ a: l.a, b: l.b, main: l.main, from, to }] : [];
  });
  return { signs, houses, axes, planets, aspects };
}

function ariaLabel(chart: StreamChart): string {
  const { querent, quesited, quesited_house } = chart.significators;
  const name = (id: string) => (id in PLANET_RU ? PLANET_RU[id as PlanetId] : id);
  return `Хорарная карта на момент вопроса: ты — ${name(querent)}, предмет вопроса — ${name(quesited)} (${quesited_house} дом)`;
}
