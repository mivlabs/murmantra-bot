import { aspectBetween, daysToSignChange, type AspectKind } from '../astro/aspects';
import type { Chart } from '../astro/chart';
import { lonDelta } from '../astro/planets';
import {
  EXALTATION,
  PLANET_IDS,
  SIGN_RULER,
  faceRulerAt,
  signOf,
  termRulerAt,
  triplicityRulerAt,
  type Debility,
  type Dignity,
  type PlanetId,
} from '../astro/zodiac';
import { round3 } from './considerations';
import { nextPerfection, type Perfection } from './motion';
import { ASPECT_INSTR_RU, PLANET_CASE_RU, PLANET_RU, SIGN_IN_RU } from './ru';
import type { Significators } from './significators';

export type TestimonyKind = 'positive' | 'negative' | 'neutral';

export interface Testimony {
  /** Стабильный id правила (с уточнением через двоеточие, например `retrograde:querent`). */
  id: string;
  kind: TestimonyKind;
  /** Вес свидетельства 0..4 (0 для справочных). */
  weight: number;
  text_ru_short: string;
  data: Readonly<Record<string, string | number | boolean | null>>;
}

export interface PerfectionFact extends Perfection {
  between: readonly [PlanetId, PlanetId];
  /** `rulers`: основная пара; `moon`: Луна-ко-сигнификатор с управителем предмета. */
  via: 'rulers' | 'moon';
  prohibitedBy: PlanetId | null;
}

/** Факты для вердикта и срока. */
export interface HoraryFacts {
  perfection: PerfectionFact | null;
  moonPerfection: PerfectionFact | null;
  translation: PlanetId | null;
  collection: PlanetId | null;
  mutualReception: boolean;
  /** Управитель предмета принимает сигнификатор спрашивающей по обители или экзальтации. */
  quesitedReceivesQuerent: boolean;
}

/** Порог сожжения 8°30′, под лучами 17°, cazimi 17′ (Лилли). */
export const COMBUST_DEG = 8.5;
export const UNDER_BEAMS_DEG = 17;
export const CAZIMI_DEG = 17 / 60;

/** Скорость, ниже которой планета считается стоящей (около стоянки), градусы в сутки. */
export const STATION_SPEED: Readonly<Partial<Record<PlanetId, number>>> = {
  mercury: 0.1,
  venus: 0.1,
  mars: 0.05,
  jupiter: 0.01,
  saturn: 0.005,
};

const PERFECTION_WEIGHT: Readonly<Record<AspectKind, number>> = {
  conjunction: 4,
  trine: 4,
  sextile: 3,
  square: 2,
  opposition: 1,
};

const PERFECTION_MEANING_RU: Readonly<Record<AspectKind, string>> = {
  conjunction: 'прямая встреча, дело сбывается',
  trine: 'легко и естественно',
  sextile: 'без особых усилий, при небольшой помощи',
  square: 'с трудом и усилиями',
  opposition: 'сбудется, но с сожалением или через конфликт',
};

const DIGNITY_RU: Readonly<Record<Dignity | Debility, string>> = {
  domicile: 'обитель',
  exaltation: 'экзальтация',
  triplicity: 'триплицитет',
  term: 'терм',
  face: 'фас',
  detriment: 'изгнание',
  fall: 'падение',
  peregrine: 'перегрин, без достоинств',
};

const ANGULAR = new Set([1, 4, 7, 10]);
const CADENT = new Set([3, 6, 9, 12]);
const BENEFICS = new Set<PlanetId>(['venus', 'jupiter']);
const MALEFICS = new Set<PlanetId>(['mars', 'saturn']);

/** Подпись планеты с ролью: «Венера (ты)», «Марс (предмет вопроса)». */
export function labelOf(p: PlanetId, s: Significators): string {
  const roles: string[] = [];
  if (p === s.querent) roles.push('ты');
  if (p === s.quesited) roles.push('предмет вопроса');
  if (p === s.coQuerent) roles.push('тоже ты');
  return roles.length > 0 ? `${PLANET_RU[p]} (${roles.join(' и ')})` : PLANET_RU[p];
}

/** Какими достоинствами `host` обладает в точке `lon` (то есть принимает планету, стоящую там). */
export function receptionDignities(host: PlanetId, lon: number, isDayChart: boolean): Dignity[] {
  const sign = signOf(lon);
  const out: Dignity[] = [];
  if (SIGN_RULER[sign] === host) out.push('domicile');
  if (EXALTATION[host].sign === sign) out.push('exaltation');
  if (triplicityRulerAt(lon, isDayChart) === host) out.push('triplicity');
  if (termRulerAt(lon) === host) out.push('term');
  if (faceRulerAt(lon) === host) out.push('face');
  return out;
}

const isStrong = (d: readonly Dignity[]) => d.includes('domicile') || d.includes('exaltation');

function findProhibitor(
  chart: Chart,
  pair: readonly [PlanetId, PlanetId],
  perf: Perfection,
  exclude: ReadonlySet<PlanetId>,
): PlanetId | null {
  let by: PlanetId | null = null;
  let bestDays = perf.days;
  for (const c of PLANET_IDS) {
    if (exclude.has(c)) continue;
    for (const sig of pair) {
      const p = nextPerfection(chart.planets[c], chart.planets[sig]);
      if (p && p.days < bestDays) {
        by = c;
        bestDays = p.days;
      }
    }
  }
  return by;
}

function perfectionData(f: PerfectionFact): Testimony['data'] {
  return {
    a: f.between[0],
    b: f.between[1],
    aspect: f.kind,
    days: round3(f.days),
    degrees: round3(f.degrees),
    prohibitedBy: f.prohibitedBy,
  };
}

/** Все свидетельства по карте и сигнификаторам плюс факты для вердикта. */
export function collectTestimonies(
  chart: Chart,
  s: Significators,
): { testimonies: Testimony[]; facts: HoraryFacts } {
  const info: Testimony[] = [];
  const out: Testimony[] = [];
  const P = chart.planets;
  const facts: HoraryFacts = {
    perfection: null,
    moonPerfection: null,
    translation: null,
    collection: null,
    mutualReception: false,
    quesitedReceivesQuerent: false,
  };

  // Сигнификаторы и особые случаи.
  info.push({
    id: 'significators',
    kind: 'neutral',
    weight: 0,
    text_ru_short:
      `Ты: ${PLANET_RU[s.querent]} (управитель асцендента ${SIGN_IN_RU[s.ascSign]}). ` +
      `Предмет вопроса: ${PLANET_RU[s.quesited]} (управитель ${s.quesitedHouse} дома ${SIGN_IN_RU[s.quesitedCuspSign]}).` +
      (s.coQuerent ? ' Луна тоже говорит о тебе.' : ''),
    data: {
      querent: s.querent,
      quesited: s.quesited,
      coQuerent: s.coQuerent,
      house: s.quesitedHouse,
    },
  });
  if (s.sameRuler) {
    const text =
      s.querent === 'moon'
        ? 'У тебя и у предмета вопроса один управитель, Луна, и других сигнификаторов нет: связи карта не показывает.'
        : s.quesitedHouse === 1
          ? `Вопрос про тебя саму: ты и предмет вопроса одна планета, ${PLANET_RU[s.querent]}. Ответ показывает Луна, её аспект к ${PLANET_CASE_RU[s.querent].dat}.`
          : `У тебя и у предмета вопроса один управитель, ${PLANET_RU[s.querent]}: связь между вами показывает Луна.`;
    info.push({
      id: 'shared_ruler',
      kind: 'neutral',
      weight: 0,
      text_ru_short: text,
      data: { planet: s.querent },
    });
  }
  if (s.quesitedHouse === 7 && !s.sameRuler) {
    info.push({
      id: 'house7_other_person',
      kind: 'neutral',
      weight: 0,
      text_ru_short: `7 дом это другой человек (партнёр или оппонент): его описывает ${PLANET_RU[s.quesited]}.`,
      data: { planet: s.quesited },
    });
  }

  const significatorSet = new Set<PlanetId>([s.querent, s.quesited, 'moon']);

  // Совершение основной пары.
  if (s.pair) {
    const [a, b] = s.pair;
    const perf = nextPerfection(P[a], P[b]);
    if (perf) {
      const f: PerfectionFact = {
        ...perf,
        between: s.pair,
        via: 'rulers',
        prohibitedBy: findProhibitor(chart, s.pair, perf, significatorSet),
      };
      facts.perfection = f;
      out.push({
        id: 'perfection',
        kind: 'positive',
        weight: PERFECTION_WEIGHT[perf.kind],
        text_ru_short: `${labelOf(a, s)} и ${labelOf(b, s)} сходятся ${ASPECT_INSTR_RU[perf.kind]} до смены знака: ${PERFECTION_MEANING_RU[perf.kind]}.`,
        data: perfectionData(f),
      });
      if (f.prohibitedBy) {
        out.push({
          id: 'prohibition',
          kind: 'negative',
          weight: 4,
          text_ru_short: `Но раньше вмешивается ${PLANET_RU[f.prohibitedBy]}, первым образуя аспект к одному из них (запрещение): дело срывается или перехватывается.`,
          data: { by: f.prohibitedBy, pair: `${a}-${b}` },
        });
      }
    } else {
      const asp = aspectBetween(a, P[a], b, P[b]);
      if (asp?.applying) {
        out.push({
          id: 'perfects_after_sign_change',
          kind: 'negative',
          weight: 2,
          text_ru_short: `${labelOf(a, s)} и ${labelOf(b, s)} тянутся к аспекту, но он совершится только после смены знака: такое не засчитывается.`,
          data: { aspect: asp.kind, orb: round3(asp.orb) },
        });
      } else if (asp) {
        out.push({
          id: 'separating',
          kind: 'negative',
          weight: 3,
          text_ru_short: `${labelOf(a, s)} и ${labelOf(b, s)} расходятся после аспекта: момент встречи уже позади.`,
          data: { aspect: asp.kind, orb: round3(asp.orb) },
        });
      } else {
        out.push({
          id: 'no_perfection',
          kind: 'negative',
          weight: 3,
          text_ru_short: `${labelOf(a, s)} и ${labelOf(b, s)} не сходятся аспектом до смены знака: связи между тобой и предметом вопроса нет.`,
          data: { a, b },
        });
      }
    }

    // Совершение Луны-ко-сигнификатора с управителем предмета.
    if (s.coQuerent && s.pairReason === 'rulers') {
      const mp = nextPerfection(P.moon, P[s.quesited]);
      if (mp) {
        const pair = ['moon', s.quesited] as const;
        const f: PerfectionFact = {
          ...mp,
          between: pair,
          via: 'moon',
          prohibitedBy: findProhibitor(chart, pair, mp, significatorSet),
        };
        facts.moonPerfection = f;
        out.push({
          id: 'moon_perfection',
          kind: f.prohibitedBy ? 'neutral' : 'positive',
          weight: f.prohibitedBy ? 1 : Math.max(1, PERFECTION_WEIGHT[mp.kind] - 1),
          text_ru_short:
            `Луна (тоже ты) сходится с ${PLANET_CASE_RU[s.quesited].ins} ${ASPECT_INSTR_RU[mp.kind]}: ${PERFECTION_MEANING_RU[mp.kind]}` +
            (f.prohibitedBy ? `, но раньше вмешивается ${PLANET_RU[f.prohibitedBy]}.` : '.'),
          data: perfectionData(f),
        });
      }
    }

    // Передача и собирание света.
    const fastest = Math.max(Math.abs(P[a].speed), Math.abs(P[b].speed));
    const slowest = Math.min(Math.abs(P[a].speed), Math.abs(P[b].speed));
    for (const c of PLANET_IDS) {
      if (c === a || c === b) continue;
      const pc = P[c];
      if (!facts.translation && Math.abs(pc.speed) > fastest) {
        for (const [from, to] of [
          [a, b],
          [b, a],
        ] as const) {
          const sep = aspectBetween(c, pc, from, P[from]);
          if (!sep || sep.applying) continue;
          const app = nextPerfection(pc, P[to]);
          if (!app) continue;
          facts.translation = c;
          out.push({
            id: 'translation',
            kind: 'positive',
            weight: 3,
            text_ru_short: `${PLANET_RU[c]} отходит от ${PLANET_CASE_RU[from].gen} и идёт к ${PLANET_CASE_RU[to].dat}: передача света, дело сведёт посредник или третье лицо.`,
            data: { by: c, from, to, aspect: app.kind, days: round3(app.days) },
          });
          break;
        }
      }
      if (!facts.collection && Math.abs(pc.speed) < slowest) {
        const pa = nextPerfection(P[a], pc);
        const pb = nextPerfection(P[b], pc);
        if (pa && pb) {
          facts.collection = c;
          out.push({
            id: 'collection',
            kind: 'positive',
            weight: 2,
            text_ru_short: `${PLANET_RU[a]} и ${PLANET_RU[b]} идут к аспекту с ${PLANET_CASE_RU[c].ins}, планетой медленнее их: собирание света, дело может решить кто-то более влиятельный.`,
            data: { by: c, aspectA: pa.kind, aspectB: pb.kind },
          });
        }
      }
    }
  }

  // Рецепции между управителями (только если это разные планеты).
  if (!s.sameRuler) {
    const q = s.querent;
    const d = s.quesited;
    const dReceivesQ = receptionDignities(d, P[q].lon, chart.isDayChart);
    const qReceivesD = receptionDignities(q, P[d].lon, chart.isDayChart);
    facts.quesitedReceivesQuerent = isStrong(dReceivesQ);
    facts.mutualReception = isStrong(dReceivesQ) && isStrong(qReceivesD);
    const data = {
      quesitedReceivesQuerent: dReceivesQ.join(','),
      querentReceivesQuesited: qReceivesD.join(','),
    };
    if (facts.mutualReception) {
      out.push({
        id: 'mutual_reception',
        kind: 'positive',
        weight: 3,
        text_ru_short: `${labelOf(q, s)} и ${labelOf(d, s)} во взаимной рецепции: обе стороны хотят этого и готовы идти навстречу.`,
        data,
      });
    } else {
      if (isStrong(dReceivesQ)) {
        out.push({
          id: 'reception:quesited_receives_querent',
          kind: 'positive',
          weight: 2,
          text_ru_short: `${labelOf(d, s)} принимает ${PLANET_CASE_RU[q].acc} (${dReceivesQ.map((x) => DIGNITY_RU[x]).join(', ')}): предмет вопроса к тебе расположен.`,
          data,
        });
      }
      if (isStrong(qReceivesD)) {
        out.push({
          id: 'reception:querent_receives_quesited',
          kind: 'positive',
          weight: 1,
          text_ru_short: `${labelOf(q, s)} принимает ${PLANET_CASE_RU[d].acc} (${qReceivesD.map((x) => DIGNITY_RU[x]).join(', ')}): тебе это действительно нужно.`,
          data,
        });
      }
      if (
        !isStrong(dReceivesQ) &&
        !isStrong(qReceivesD) &&
        (dReceivesQ.length > 0 || qReceivesD.length > 0)
      ) {
        out.push({
          id: 'weak_reception',
          kind: 'positive',
          weight: 1,
          text_ru_short: `Между ${PLANET_CASE_RU[q].ins} и ${PLANET_CASE_RU[d].ins} слабая рецепция (по ${[...dReceivesQ, ...qReceivesD].map((x) => DIGNITY_RU[x]).join(', ')}): немного симпатии, но без реальной силы.`,
          data,
        });
      }
    }
  }

  // Состояние каждого сигнификатора.
  const roles: Array<[PlanetId, string]> = [[s.querent, 'querent']];
  if (s.quesited !== s.querent) roles.push([s.quesited, 'quesited']);
  if (s.coQuerent) roles.push([s.coQuerent, 'co_querent']);
  for (const [p, role] of roles) {
    const pl = P[p];
    const label = labelOf(p, s);
    const minor = role === 'co_querent';
    const { score, dignities, debilities } = pl.dignity;
    if (score >= 4) {
      out.push({
        id: `dignity:${role}`,
        kind: 'positive',
        weight: minor ? 1 : 2,
        text_ru_short: `${label} ${SIGN_IN_RU[pl.sign]}: сильное положение (${dignities.map((x) => DIGNITY_RU[x]).join(', ')}), есть ресурс действовать.`,
        data: { planet: p, score },
      });
    } else if (score <= -4) {
      out.push({
        id: `debility:${role}`,
        kind: 'negative',
        weight: minor ? 1 : 2,
        text_ru_short: `${label} ${SIGN_IN_RU[pl.sign]}: слабое положение (${debilities.map((x) => DIGNITY_RU[x]).join(', ')}), мало сил или возможностей.`,
        data: { planet: p, score },
      });
    }
    if (ANGULAR.has(pl.house)) {
      out.push({
        id: `angular:${role}`,
        kind: 'positive',
        weight: 1,
        text_ru_short: `${label} в угловом ${pl.house} доме: сила и активность.`,
        data: { planet: p, house: pl.house },
      });
    } else if (CADENT.has(pl.house)) {
      out.push({
        id: `cadent:${role}`,
        kind: 'negative',
        weight: 1,
        text_ru_short: `${label} в падающем ${pl.house} доме: мало влияния на события.`,
        data: { planet: p, house: pl.house },
      });
    }
    if (pl.retrograde) {
      out.push({
        id: `retrograde:${role}`,
        kind: 'negative',
        weight: 2,
        text_ru_short: `${label} в ретроградном движении: откаты, возвраты, передумывание.`,
        data: { planet: p, speed: round3(pl.speed) },
      });
    }
    const stationLimit = STATION_SPEED[p];
    if (stationLimit !== undefined && Math.abs(pl.speed) < stationLimit) {
      out.push({
        id: `station:${role}`,
        kind: 'neutral',
        weight: 1,
        text_ru_short: `${label}: почти стоянка перед сменой направления, события замирают, сроки неточны.`,
        data: { planet: p, speed: round3(pl.speed) },
      });
    }
    if (p !== 'sun') {
      const dist = Math.abs(lonDelta(P.sun.lon, pl.lon));
      const data = { planet: p, distance: round3(dist) };
      if (dist < CAZIMI_DEG) {
        out.push({
          id: `cazimi:${role}`,
          kind: 'positive',
          weight: 3,
          text_ru_short: `${label} в самом сердце Солнца (cazimi): особая сила и поддержка.`,
          data,
        });
      } else if (dist < COMBUST_DEG) {
        out.push({
          id: `combust:${role}`,
          kind: 'negative',
          weight: 3,
          text_ru_short: `${label}: сожжение Солнцем, бессилие, страх или скрытность, ситуацию не видно ясно.`,
          data,
        });
      } else if (dist < UNDER_BEAMS_DEG) {
        out.push({
          id: `under_beams:${role}`,
          kind: 'negative',
          weight: 1,
          text_ru_short: `${label} под лучами Солнца: слабость и неясность.`,
          data,
        });
      }
    }
  }

  // Следующий аспект Луны.
  const moonWindow = daysToSignChange(P.moon);
  let next: (Perfection & { to: PlanetId }) | null = null;
  for (const id of PLANET_IDS) {
    if (id === 'moon') continue;
    const np = nextPerfection(P.moon, P[id], moonWindow);
    if (np && (!next || np.days < next.days)) next = { ...np, to: id };
  }
  if (next) {
    const hard = next.kind === 'square' || next.kind === 'opposition';
    const kind: TestimonyKind =
      BENEFICS.has(next.to) && !hard
        ? 'positive'
        : MALEFICS.has(next.to) && hard
          ? 'negative'
          : 'neutral';
    out.push({
      id: 'moon_next',
      kind,
      weight: kind === 'neutral' ? 0 : 1,
      text_ru_short: `Следующий аспект Луны: ${ASPECT_INSTR_RU[next.kind]} с ${PLANET_CASE_RU[next.to].ins}, это показывает, куда ведёт ситуация.`,
      data: { to: next.to, aspect: next.kind, days: round3(next.days) },
    });
  }

  const sorted = out
    .map((t, i) => ({ t, i }))
    .sort((x, y) => y.t.weight - x.t.weight || x.i - y.i)
    .map(({ t }) => t);
  return { testimonies: [...info, ...sorted], facts };
}
