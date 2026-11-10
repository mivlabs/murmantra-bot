import type { ReadingOutput, StreamChart } from '@ezokot/contracts';
import {
  AstroError,
  buildChart,
  houseLabelRu,
  horaryLlmFacts,
  judge,
  PLANET_IDS,
  type Chart,
  type HoraryJudgement,
  type HoraryVerdict,
} from '@ezokot/core';
import { z } from 'zod';
import type { HoraryInput } from '../../llm/inputs';

/**
 * Хорар на сервере (docs/business-processes.md 2.8): карта на момент создания reading и
 * координаты города → движок правил (`core/horary`). Всё посчитанное лежит в `readings.input`:
 * карта (для колеса и сторис), суждение целиком (для перегенерации без пересчёта).
 * Текста вопроса в input нет, он в `questions`.
 */

export interface HoraryCity {
  id: number;
  name_ru: string;
  lat: number;
  lon: number;
  tz: string;
}

const cityShape = z.object({
  id: z.number().int(),
  name_ru: z.string(),
  lat: z.number(),
  lon: z.number(),
  tz: z.string(),
});

const verdictShape = z.enum(['yes', 'no', 'unclear']);

/** Минимум полей суждения, на которые опирается сервер; остальное хранится как есть. */
const judgementShape = z
  .object({
    verdict: verdictShape,
    radical: z.boolean(),
    reason: z.string(),
    confidence: z.string(),
    significators: z
      .object({ querent: z.string(), quesited: z.string(), quesitedHouse: z.number().int() })
      .passthrough(),
    testimonies: z.array(
      z
        .object({
          id: z.string(),
          kind: z.enum(['positive', 'negative', 'neutral']),
          weight: z.number(),
          text_ru_short: z.string(),
        })
        .passthrough(),
    ),
    considerations: z.array(
      z.object({ id: z.string(), blocking: z.boolean(), text_ru: z.string() }).passthrough(),
    ),
    timing: z
      .object({
        unit: z.enum(['days', 'weeks', 'months']),
        low: z.number().int(),
        high: z.number().int(),
        text_ru: z.string(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const chartShape = z
  .object({
    dateUtc: z.string(),
    asc: z.number(),
    mc: z.number(),
    cusps: z.array(z.number()).length(12),
    planets: z.record(
      z.string(),
      z
        .object({
          lon: z.number(),
          sign: z.string(),
          degreeInSign: z.number(),
          house: z.number().int(),
          retrograde: z.boolean(),
        })
        .passthrough(),
    ),
    aspects: z.array(
      z
        .object({
          a: z.string(),
          b: z.string(),
          kind: z.string(),
          orb: z.number(),
          applying: z.boolean(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

export const horaryInputSchema = z.object({
  moment_utc: z.string(),
  city: cityShape,
  house: z.number().int().min(1).max(12),
  quesited_label: z.string().optional(),
  chart: chartShape,
  judgement: judgementShape,
});
export type HoraryStoredInput = z.infer<typeof horaryInputSchema>;

/** Reading, который не считали: город за полярным кругом. Кредит не списывается. */
export const horaryFailureSchema = z.object({
  moment_utc: z.string(),
  city: cityShape,
  failure: z.object({ code: z.literal('unsupported_latitude'), message: z.string() }),
});
export type HoraryFailureInput = z.infer<typeof horaryFailureSchema>;

export const UNSUPPORTED_LATITUDE_MESSAGE =
  'За полярным кругом хорарная карта не строится: дома неба там ломаются. Звёзды не списаны. ' +
  'Если ты сейчас в другом городе, выбери его в профиле и спроси снова.';

export type HoraryComputation =
  | { kind: 'ok'; input: HoraryStoredInput; radical: boolean }
  | { kind: 'unsupported_latitude'; input: HoraryFailureInput };

/** Карта и суждение на момент `now`. Бросает только на неожиданных ошибках расчёта. */
export function computeHorary(args: {
  now: Date;
  city: HoraryCity;
  house: number;
  quesitedLabel?: string;
}): HoraryComputation {
  const moment = args.now.toISOString();
  let chart: Chart;
  try {
    chart = buildChart({ dateUtc: args.now, lat: args.city.lat, lon: args.city.lon });
  } catch (err) {
    if (err instanceof AstroError && err.code === 'unsupported_latitude') {
      return {
        kind: 'unsupported_latitude',
        input: {
          moment_utc: moment,
          city: args.city,
          failure: { code: 'unsupported_latitude', message: UNSUPPORTED_LATITUDE_MESSAGE },
        },
      };
    }
    throw err;
  }
  const judgement = judge({ chart, quesitedHouse: args.house });
  // JSON-круг: в input только сериализуемое (без undefined и прототипов).
  const input = horaryInputSchema.parse(
    JSON.parse(
      JSON.stringify({
        moment_utc: moment,
        city: args.city,
        house: args.house,
        ...(args.quesitedLabel ? { quesited_label: args.quesitedLabel } : {}),
        chart,
        judgement,
      }),
    ),
  );
  return { kind: 'ok', input, radical: judgement.radical };
}

/**
 * Канон вопроса для дедупа хорара: нижний регистр, ё → е, без пунктуации, кавычек и символов
 * (всё, что не буква и не цифра, становится пробелом), схлопнутые пробелы, trim.
 */
export function canonicalQuestion(s: string): string {
  return s
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const VERDICT_LABEL_RU: Readonly<Record<HoraryVerdict, string>> = {
  yes: 'Скорее да',
  no: 'Скорее нет',
  unclear: 'Пока рано',
};

/** Поля output, которые берутся только из движка (не из текста LLM). */
export function horaryVerdictFields(
  input: HoraryStoredInput,
): Pick<ReadingOutput, 'verdict' | 'verdict_label' | 'timing'> {
  const j = input.judgement;
  return {
    verdict: j.verdict,
    verdict_label: VERDICT_LABEL_RU[j.verdict],
    ...(j.timing
      ? {
          timing: {
            unit: j.timing.unit,
            low: j.timing.low,
            high: j.timing.high,
            text_ru: j.timing.text_ru,
          },
        }
      : {}),
  };
}

/**
 * Нерадикальная карта (ранний или поздний ASC): ответ без LLM и без списания кредита
 * (решение по умолчанию из куска 16, Мария может поменять).
 */
export function notRadicalOutput(input: HoraryStoredInput): ReadingOutput {
  const reasons = input.judgement.considerations.filter((c) => c.blocking).map((c) => c.text_ru);
  return {
    title: 'Пока рано спрашивать',
    paragraphs: [
      'Карта этого момента не готова отвечать: по классическим правилам хорара такой вопрос лучше отложить.',
      ...reasons,
      'Звёзды за этот вопрос не списаны. Вернись к нему, когда ситуация чуть сдвинется или появятся новые обстоятельства, и спроси снова.',
    ],
    advice: 'Дай вопросу немного созреть и задай его ещё раз позже.',
    quote: 'Иногда лучший ответ звёзд: подожди.',
    ...horaryVerdictFields(input),
  };
}

/** Вход промпта: только свидетельства, вердикт, срок, предупреждения и предмет вопроса. */
export function horaryProductInput(input: HoraryStoredInput, question: string): HoraryInput {
  const facts = horaryLlmFacts(input.judgement as unknown as HoraryJudgement);
  return {
    question,
    houseLabel: houseLabelRu(input.house, input.quesited_label),
    ...facts,
  };
}

/** Данные для колеса (SSE `chart`). */
export function horaryChartView(input: HoraryStoredInput): StreamChart {
  const { chart, judgement } = input;
  const planets: StreamChart['planets'] = [];
  for (const id of PLANET_IDS) {
    const p = chart.planets[id];
    if (!p) continue;
    planets.push({
      id,
      lon: p.lon,
      sign: p.sign,
      degree_in_sign: p.degreeInSign,
      house: p.house,
      retrograde: p.retrograde,
    });
  }
  return {
    moment_utc: input.moment_utc,
    city: { id: input.city.id, name_ru: input.city.name_ru },
    asc: chart.asc,
    mc: chart.mc,
    cusps: chart.cusps,
    planets,
    aspects: chart.aspects.map((a) => ({
      a: a.a,
      b: a.b,
      kind: a.kind,
      orb: a.orb,
      applying: a.applying,
    })),
    significators: {
      querent: judgement.significators.querent,
      quesited: judgement.significators.quesited,
      quesited_house: judgement.significators.quesitedHouse,
    },
    verdict: judgement.verdict,
    radical: judgement.radical,
  };
}
