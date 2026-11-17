import { describe, expect, it } from 'vitest';
import { buildShareModel, NEUTRAL_QUOTE, roman } from './model';
import { QUOTE_MAX } from './text';
import { LONG_NAMES, SOURCES } from './test-support';

const link = 't.me/ezokot_bot/app';

describe('buildShareModel', () => {
  it('карта дня: листок с числом и днём недели, перевёрнутая подписана', () => {
    const m = buildShareModel(SOURCES.daily, { link });
    expect(m).toMatchObject({
      template: 'leaf',
      label: 'карта дня',
      title: 'Колесо Фортуны',
      subtitle: 'X · перевёрнутая',
      // 10 ноября 2026 это вторник, дата берётся из самого расклада
      bar: ['Ноябрь', 'Вторник'],
      day: 10,
      red: false,
      link,
    });
    expect(m?.cards?.[0]).toMatchObject({ cardId: 'major-10-wheel-of-fortune', reversed: true });
    expect(Array.from(m?.quote ?? '').length).toBeLessThanOrEqual(QUOTE_MAX);
  });

  it('цитата: quote, иначе advice, иначе нейтральная фраза, но не первый абзац', () => {
    // advice и quote в контракте обязательные: «нет» = пустая строка (парсер LLM без раздела).
    const out = SOURCES.daily.output as Record<string, unknown>;
    const withOutput = (o: Record<string, unknown>) =>
      buildShareModel({ ...SOURCES.daily, output: { ...out, ...o } }, { link })?.quote;
    const para = 'Первый абзац с личными подробностями вопроса.';
    expect(withOutput({ quote: 'Шаг за шагом', advice: 'Отдохни', paragraphs: [para] })).toBe(
      'Шаг за шагом',
    );
    expect(withOutput({ quote: '', advice: 'Отдохни', paragraphs: [para] })).toBe('Отдохни');
    expect(withOutput({ quote: '', advice: '', paragraphs: [para] })).toBe(NEUTRAL_QUOTE);
  });

  it('да/нет: вердикт крупно, карта в подписи', () => {
    expect(buildShareModel(SOURCES.yesno, { link, date: '2026-11-17' })).toMatchObject({
      template: 'verdict',
      label: 'одна карта · Солнце',
      title: 'Да',
      bar: ['Одна карта', '17 ноября'],
      cards: [{ cardId: 'major-19-sun' }],
    });
  });

  it('расклад: все карты мини, заголовком последняя', () => {
    const m = buildShareModel(SOURCES.spread, { link });
    expect(m?.template).toBe('spread');
    expect(m?.label).toBe('мой расклад');
    expect(m?.title).toBe('Луна');
    expect(m?.cards).toHaveLength(5);
    expect(m?.cards?.[2]?.reversed).toBe(true);
  });

  it('портрет: три аркана, заголовок = личность', () => {
    const m = buildShareModel(SOURCES.portrait, { link });
    expect(m?.template).toBe('portrait');
    expect(m?.label).toBe('мой аркан');
    expect(m?.cards).toHaveLength(3);
    expect(m?.title).toBe(m?.cards?.[0]?.name);
    expect(m?.bar[0]).toBe('Мой аркан');
  });

  it('хорар: вердикт из output, срок, колесо', () => {
    const m = buildShareModel(SOURCES.horary, { link });
    expect(m).toMatchObject({
      template: 'horary',
      label: 'ответ звёзд',
      title: 'Скорее да',
      subtitle: 'ориентировочно 3–4 недели',
      bar: ['Ответ звёзд', ''],
    });
    expect(m?.wheel?.cusps).toHaveLength(12);
  });

  it('совместимость: два имени и центр пары, пустые имена заменяются', () => {
    const m = buildShareModel(SOURCES.compat, { link, names: LONG_NAMES });
    expect(m?.template).toBe('compat');
    expect(m?.label).toBe('наша пара');
    expect(m?.names?.[0].length).toBeLessThanOrEqual(24);
    expect(m?.names?.[1]).toBe('Оля ⭐');
    expect(buildShareModel(SOURCES.compat, { link, names: [null, ' '] })?.names).toEqual([
      'Я',
      'Ты',
    ]);
  });

  it('вопрос в карточку не попадает ни в каком шаблоне', () => {
    const secret = 'Секретный вопрос про Петю';
    for (const src of Object.values(SOURCES)) {
      const withQuestion = { ...src, input: { ...(src.input as object), question: secret } };
      const m = buildShareModel(withQuestion, { link, names: LONG_NAMES });
      expect(JSON.stringify(m)).not.toContain('Секретный');
    }
  });

  it('roman: номера арканов', () => {
    expect([0, 4, 9, 14, 17, 22].map(roman)).toEqual(['0', 'IV', 'IX', 'XIV', 'XVII', 'XXII']);
  });

  it('без готового output или с неизвестным видом: null', () => {
    expect(buildShareModel({ ...SOURCES.daily, output: null }, { link })).toBeNull();
    expect(buildShareModel({ ...SOURCES.daily, kind: 'unknown' }, { link })).toBeNull();
    expect(buildShareModel({ ...SOURCES.daily, input: {} }, { link })).toBeNull();
  });
});
