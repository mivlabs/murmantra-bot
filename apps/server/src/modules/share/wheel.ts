import type { StreamChart } from '@ezokot/contracts';

/**
 * Мини-колесо хорарной карты для сторис: SVG без текста (resvg не нужны шрифты), только круги,
 * куспиды, планеты точками. ASC слева, знаки против часовой, как в `ChartWheel` во фронте.
 * Сигнификаторы крупнее и цветом, применяющийся аспект между ними линией.
 */

// Чернила, кобальт сигнификаторов и светлое поле листка (design-direction, «ЗАФИКСИРОВАНО 17.11»).
const INK = '#17130F';
const GOLD = '#17130F';
const ROSE = '#2B43D3';
const PAPER = '#FBF8F1';

const r2 = (n: number) => Math.round(n * 100) / 100;

export function wheelSvg(chart: StreamChart, size: number): string {
  const c = size / 2;
  const outer = c - 4;
  const zodiacInner = outer * 0.84;
  const houseInner = outer * 0.3;
  const planetR = outer * 0.66;
  // долгота → точка: ASC на 180° (слева), рост долготы против часовой
  const pt = (lon: number, r: number): [number, number] => {
    const a = ((180 + lon - chart.asc) * Math.PI) / 180;
    return [r2(c + r * Math.cos(a)), r2(c - r * Math.sin(a))];
  };
  const line = (lon: number, r1: number, rr: number, stroke: string, w: number) => {
    const [x1, y1] = pt(lon, r1);
    const [x2, y2] = pt(lon, rr);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  const parts: string[] = [];
  parts.push(
    `<circle cx="${c}" cy="${c}" r="${outer}" fill="${PAPER}" stroke="${GOLD}" stroke-width="3"/>`,
  );
  parts.push(
    `<circle cx="${c}" cy="${c}" r="${r2(zodiacInner)}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="2"/>`,
  );
  parts.push(
    `<circle cx="${c}" cy="${c}" r="${r2(houseInner)}" fill="none" stroke="${INK}" stroke-opacity=".25" stroke-width="2"/>`,
  );
  // границы знаков и пунктир градусов
  for (let s = 0; s < 12; s++) parts.push(line(s * 30, zodiacInner, outer, INK, 1.5));
  for (let d = 0; d < 360; d += 10) {
    if (d % 30 !== 0) parts.push(line(d, outer - (outer - zodiacInner) * 0.28, outer, GOLD, 1.2));
  }
  // куспиды; оси ASC–DSC и MC–IC толще
  chart.cusps.forEach((cusp, i) => {
    const axis = i === 0 || i === 3 || i === 6 || i === 9;
    parts.push(line(cusp, houseInner, zodiacInner, INK, axis ? 3 : 1.2));
  });
  // ASC: стрелка-треугольник у внешнего круга
  const [ax, ay] = pt(chart.asc, outer + 2);
  parts.push(
    `<polygon points="${ax},${ay} ${r2(ax + 16)},${r2(ay - 9)} ${r2(ax + 16)},${r2(ay + 9)}" fill="${GOLD}"/>`,
  );

  const sig = new Set([chart.significators.querent, chart.significators.quesited]);
  const pos = new Map<string, number>(chart.planets.map((p) => [p.id, p.lon]));
  const q = pos.get(chart.significators.querent);
  const w = pos.get(chart.significators.quesited);
  const applying = chart.aspects.find(
    (a) =>
      a.applying &&
      ((a.a === chart.significators.querent && a.b === chart.significators.quesited) ||
        (a.b === chart.significators.querent && a.a === chart.significators.quesited)),
  );
  if (applying && q !== undefined && w !== undefined) {
    const [x1, y1] = pt(q, planetR);
    const [x2, y2] = pt(w, planetR);
    parts.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${ROSE}" stroke-width="4" stroke-dasharray="10 8" stroke-linecap="round"/>`,
    );
  }
  for (const p of chart.planets) {
    const big = sig.has(p.id);
    const [x, y] = pt(p.lon, planetR);
    parts.push(
      big
        ? `<circle cx="${x}" cy="${y}" r="${r2(size * 0.03)}" fill="${ROSE}" stroke="${PAPER}" stroke-width="4"/>`
        : `<circle cx="${x}" cy="${y}" r="${r2(size * 0.016)}" fill="${INK}" fill-opacity=".75"/>`,
    );
  }
  parts.push(`<circle cx="${c}" cy="${c}" r="${r2(size * 0.012)}" fill="${GOLD}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${parts.join('')}</svg>`;
}
