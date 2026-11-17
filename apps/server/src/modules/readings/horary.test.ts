import { StreamChart } from '@ezokot/contracts';
import { buildChart, judge } from '@ezokot/core';
import { describe, expect, it } from 'vitest';
import { buildReadingRequest } from '../../llm/products';
import { toProductInput } from './compute';
import {
  canonicalQuestion,
  computeHorary,
  horaryChartView,
  horaryVerdictFields,
  notRadicalOutput,
  UNSUPPORTED_LATITUDE_MESSAGE,
} from './horary';

const MOSCOW = { id: 1, name_ru: 'Москва', lat: 55.7522, lon: 37.6156, tz: 'Europe/Moscow' };
const MURMANSK = { id: 2, name_ru: 'Мурманск', lat: 68.9792, lon: 33.0925, tz: 'Europe/Moscow' };
// Моменты подобраны сканированием (Москва, вопрос 7 дома).
const AT = {
  notRadical: new Date('2026-11-10T09:00:00Z'),
  yes: new Date('2026-11-10T09:07:00Z'),
  no: new Date('2026-11-10T11:34:00Z'),
};

describe('canonicalQuestion', () => {
  it('регистр, ё, пунктуация, кавычки и пробелы не важны', () => {
    const base = canonicalQuestion('Вернётся ли Саша?');
    expect(base).toBe('вернется ли саша');
    for (const v of ['  вернется ЛИ «Саша»?!', 'Вернётся   ли Саша...', '"Вернется, ли — Саша"']) {
      expect(canonicalQuestion(v)).toBe(base);
    }
    expect(canonicalQuestion('Вернётся ли Петя?')).not.toBe(base);
  });
});

describe('computeHorary', () => {
  it('карта и суждение совпадают с core, input сериализуем', () => {
    const r = computeHorary({
      now: AT.no,
      city: MOSCOW,
      house: 7,
      quesitedLabel: 'бывший партнёр',
    });
    if (r.kind !== 'ok') throw new Error('ожидали карту');
    const expected = judge({
      chart: buildChart({ dateUtc: AT.no, lat: MOSCOW.lat, lon: MOSCOW.lon }),
      quesitedHouse: 7,
    });
    expect(r.radical).toBe(true);
    expect(r.input.judgement.verdict).toBe(expected.verdict);
    expect(r.input.judgement.verdict).toBe('no');
    expect(r.input.moment_utc).toBe(AT.no.toISOString());
    expect(JSON.parse(JSON.stringify(r.input))).toEqual(r.input);
  });

  it('за полярным кругом: отказ с понятным текстом, без карты', () => {
    const r = computeHorary({ now: AT.no, city: MURMANSK, house: 7 });
    expect(r.kind).toBe('unsupported_latitude');
    if (r.kind !== 'unsupported_latitude') return;
    expect(r.input.failure).toEqual({
      code: 'unsupported_latitude',
      message: UNSUPPORTED_LATITUDE_MESSAGE,
    });
    expect(r.input).not.toHaveProperty('chart');
  });

  it('нерадикальная карта: «пока рано», вердикт unclear из движка', () => {
    const r = computeHorary({ now: AT.notRadical, city: MOSCOW, house: 7 });
    if (r.kind !== 'ok') throw new Error('ожидали карту');
    expect(r.radical).toBe(false);
    const out = notRadicalOutput(r.input);
    expect(out).toMatchObject({ verdict: 'unclear', verdict_label: 'Пока рано' });
    expect(out.paragraphs.length).toBeGreaterThanOrEqual(3);
  });

  it('«да» несёт срок от движка', () => {
    const r = computeHorary({ now: AT.yes, city: MOSCOW, house: 7 });
    if (r.kind !== 'ok') throw new Error('ожидали карту');
    const f = horaryVerdictFields(r.input);
    expect(f.verdict).toBe('yes');
    expect(f.verdict_label).toBe('Скорее да');
    expect(f.timing?.text_ru).toMatch(/^ориентировочно/);
  });
});

describe('вход LLM и колесо', () => {
  const r = computeHorary({ now: AT.no, city: MOSCOW, house: 7, quesitedLabel: 'бывший партнёр' });
  if (r.kind !== 'ok') throw new Error('ожидали карту');

  it('промпт получает свидетельства, вердикт и предмет вопроса, но не карту', () => {
    const input = toProductInput('horary', r.input, {
      question: 'Вернётся ли Саша?',
      normalizedQuestion: 'Вернётся ли бывший партнёр?',
    });
    expect(input).toMatchObject({
      question: 'Вернётся ли бывший партнёр?',
      houseLabel: 'бывший партнёр (7 дом)',
      verdict: 'no',
    });
    const req = buildReadingRequest(
      'horary',
      input as Parameters<typeof buildReadingRequest<'horary'>>[1],
    );
    expect(req.user).toContain('Вердикт движка (не менять): нет');
    expect(req.user).not.toContain('Саша');
    expect(req.user).not.toContain(String(r.input.chart.asc));
  });

  it('данные колеса проходят схему контракта', () => {
    const view = horaryChartView(r.input);
    expect(StreamChart.parse(view)).toEqual(view);
    expect(view.planets).toHaveLength(7);
    expect(view.city).toEqual({ id: 1, name_ru: 'Москва' });
  });
});
