import type { NatalChartResponse } from '@ezokot/contracts';
import { m, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import { cx } from '../lib/cx';
import { houseMidpoint, polar, screenAngle, SIGN_GLYPHS, spreadAngles } from '../lib/horary';
import { NATAL_GLYPHS, natalAriaLabel } from '../lib/natal';

const INK = '#17130F';
const PAPER = '#F2EDE3';
const FIELD = '#FBF8F1';
const HAIR = 'rgba(23,19,15,0.35)';

// Радиусы в единицах viewBox (-112..112).
const R_OUTER = 106;
const R_SIGNS_IN = 86;
const R_SIGN_GLYPH = 96;
const R_PLANET = 67;
const PLANET_DOT = 8.5;
const R_HOUSE_NUM = 47;
const R_ASPECTS = 38;
/** Хорда 2·67·sin(Δ/2) ≥ 2·8,5 + зазор. */
const PLANET_MIN_GAP = 16.5;

const SYMBOL_FONT =
  '"Noto Sans Symbols 2","Noto Sans Symbols","Segoe UI Symbol","DejaVu Sans",sans-serif';
const VS15 = '︎';
const NUM_FONT = "'Libre Franklin', 'Helvetica Neue', Arial, sans-serif";

type Pt = { x: number; y: number };

/**
 * Натальная карта колесом: знаки, дома (если известно время), 10 планет и узел, мажорные
 * аспекты внутри. Без времени рождения 0° Овна слева, домов нет. Тушь по бумаге: напряжённые
 * аспекты сплошной линией, гармоничные пунктиром. Считает сервер (`core/natal`).
 */
export function NatalWheel({
  chart,
  instant = false,
  className,
}: {
  chart: NatalChartResponse;
  instant?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const still = instant || reduce === true;
  const geo = useMemo(() => layout(chart), [chart]);
  const t = (delay: number) =>
    still ? { duration: 0 } : { duration: 0.55, ease: 'easeOut' as const, delay };
  const from = (v: Record<string, number>) => (still ? false : v);

  return (
    <svg
      viewBox="-112 -112 224 224"
      role="img"
      aria-label={natalAriaLabel(chart)}
      className={cx('mx-auto block aspect-square w-full max-w-[420px] overflow-visible', className)}
      style={{ fontFamily: SYMBOL_FONT }}
    >
      <m.g
        initial={from({ opacity: 0, scale: 0.88 })}
        animate={{ opacity: 1, scale: 1 }}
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
            <text x={s.glyph.x} y={s.glyph.y + 4} textAnchor="middle" fontSize={11.5} fill={INK}>
              {SIGN_GLYPHS[s.i]}
              {VS15}
            </text>
          </g>
        ))}
      </m.g>

      <m.g initial={from({ opacity: 0 })} animate={{ opacity: 1 }} transition={t(0.45)}>
        <circle r={R_ASPECTS} fill={FIELD} stroke={INK} strokeWidth={0.9} />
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
              y={h.num.y + 2.4}
              textAnchor="middle"
              fontSize={6.5}
              fill={INK}
              fontFamily={NUM_FONT}
              fontWeight={500}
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
            fontSize={5.8}
            fill={INK}
            fontFamily={NUM_FONT}
            fontWeight={600}
            letterSpacing=".06em"
          >
            {a.label}
          </text>
        ))}
        {geo.aspects.map((l) => (
          <line
            key={`${l.a}-${l.b}`}
            x1={l.from.x}
            y1={l.from.y}
            x2={l.to.x}
            y2={l.to.y}
            stroke={INK}
            strokeWidth={l.hard ? 0.8 : 0.6}
            strokeDasharray={l.hard ? undefined : '1.6 2.2'}
            strokeOpacity={0.75}
          />
        ))}
      </m.g>

      {geo.planets.map((p, i) => (
        <g key={p.id} data-point={p.id}>
          <line
            x1={p.tick[0].x}
            y1={p.tick[0].y}
            x2={p.tick[1].x}
            y2={p.tick[1].y}
            stroke={INK}
            strokeWidth={1.1}
          />
          <m.g
            initial={from({ x: 0, y: 0, opacity: 0, scale: 0.5 })}
            animate={{ x: p.at.x, y: p.at.y, opacity: 1, scale: 1 }}
            transition={
              still
                ? { duration: 0 }
                : { type: 'spring', stiffness: 90, damping: 15, delay: 0.8 + i * 0.07 }
            }
          >
            <circle r={PLANET_DOT} fill={PAPER} stroke={INK} strokeWidth={1.2} />
            <text y={3.8} textAnchor="middle" fontSize={10.5} fill={INK}>
              {NATAL_GLYPHS[p.id]}
              {VS15}
            </text>
            {p.retrograde && (
              <text x={7.5} y={-5.5} fontSize={5} fill={INK} fontFamily={NUM_FONT}>
                R
              </text>
            )}
          </m.g>
        </g>
      ))}
    </svg>
  );
}

interface Layout {
  signs: { i: number; line: [Pt, Pt]; glyph: Pt }[];
  houses: { n: number; line: [Pt, Pt]; num: Pt; angular: boolean }[];
  axes: { label: string; at: Pt }[];
  planets: {
    id: NatalChartResponse['points'][number]['id'];
    at: Pt;
    tick: [Pt, Pt];
    retrograde: boolean;
  }[];
  aspects: { a: string; b: string; hard: boolean; from: Pt; to: Pt }[];
}

function layout(chart: NatalChartResponse): Layout {
  // Без времени рождения ASC нет: кладём 0° Овна слева.
  const asc = chart.asc ?? 0;
  const ang = (lon: number) => screenAngle(lon, asc);
  const signs = SIGN_GLYPHS.map((_, i) => ({
    i,
    line: [polar(ang(i * 30), R_SIGNS_IN), polar(ang(i * 30), R_OUTER)] as [Pt, Pt],
    glyph: polar(ang(i * 30 + 15), R_SIGN_GLYPH),
  }));
  const cusps = chart.cusps;
  const houses = cusps
    ? cusps.map((c, k) => ({
        n: k + 1,
        line: [polar(ang(c), R_ASPECTS), polar(ang(c), R_SIGNS_IN)] as [Pt, Pt],
        num: polar(ang(houseMidpoint(cusps, k + 1)), R_HOUSE_NUM),
        angular: k % 3 === 0,
      }))
    : [];
  const axes =
    chart.asc !== null && chart.mc !== null
      ? [
          { label: 'ASC', at: polar(ang(chart.asc) - 6, R_SIGNS_IN - 6) },
          { label: 'MC', at: polar(ang(chart.mc) - 6, R_SIGNS_IN - 6) },
        ]
      : [];
  const real = chart.points.map((p) => ang(p.lon));
  const shown = spreadAngles(real, PLANET_MIN_GAP);
  const planets = chart.points.map((p, i) => ({
    id: p.id,
    at: polar(shown[i] ?? real[i] ?? 0, R_PLANET),
    tick: [polar(real[i] ?? 0, R_SIGNS_IN), polar(real[i] ?? 0, R_SIGNS_IN - 4.5)] as [Pt, Pt],
    retrograde: p.retrograde && p.id !== 'node',
  }));
  const lonOf = new Map(chart.points.map((p) => [p.id as string, p.lon]));
  const aspects = chart.aspects.flatMap((a) => {
    if (a.kind === 'conjunction') return [];
    const la = lonOf.get(a.a);
    const lb = lonOf.get(a.b);
    if (la === undefined || lb === undefined) return [];
    return [
      {
        a: a.a,
        b: a.b,
        hard: a.kind === 'square' || a.kind === 'opposition',
        from: polar(ang(la), R_ASPECTS),
        to: polar(ang(lb), R_ASPECTS),
      },
    ];
  });
  return { signs, houses, axes, planets, aspects };
}
