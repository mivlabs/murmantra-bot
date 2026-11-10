import { describe, expect, it } from 'vitest';
import { buildShareModel, HORARY_BACKGROUND, NEUTRAL_QUOTE } from './model';
import { QUOTE_MAX } from './text';
import { LONG_NAMES, SOURCES } from './test-support';

const link = 't.me/ezokot_bot/app';

describe('buildShareModel', () => {
  it('карта дня: одна карта фоном, перевёрнутая подписана', () => {
    const m = buildShareModel(SOURCES.daily, { link });
    expect(m).toMatchObject({
      template: 'single',
      label: 'карта дня',
      title: 'Колесо Фортуны',
      subtitle: 'перевёрнутая',
      background: 'major-10-wheel-of-fortune',
      link,
    });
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
    expect(buildShareModel(SOURCES.yesno, { link })).toMatchObject({
      template: 'single',
      label: 'да или нет · Солнце',
      title: 'Да',
      background: 'major-19-sun',
    });
  });

  it('расклад: все карты мини, фоном и заголовком последняя', () => {
    const m = buildShareModel(SOURCES.spread, { link });
    expect(m?.template).toBe('spread');
    expect(m?.label).toBe('мой расклад');
    expect(m?.title).toBe('Луна');
    expect(m?.cards).toHaveLength(5);
    expect(m?.cards?.[2]?.reversed).toBe(true);
  });

  it('портрет: три аркана с ролями, заголовок = личность', () => {
    const m = buildShareModel(SOURCES.portrait, { link });
    expect(m?.template).toBe('portrait');
    expect(m?.label).toBe('мой аркан');
    expect(m?.cards?.map((c) => c.caption)).toEqual(['личность', 'таланты', 'задача']);
    expect(m?.title).toBe(m?.cards?.[0]?.name);
    expect(m?.background).toBe(m?.cards?.[0]?.cardId);
  });

  it('хорар: вердикт из output, срок, колесо', () => {
    const m = buildShareModel(SOURCES.horary, { link });
    expect(m).toMatchObject({
      template: 'horary',
      label: 'ответ звёзд',
      title: 'Скорее да',
      subtitle: 'ориентировочно 3–4 недели',
      background: HORARY_BACKGROUND,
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

  it('без готового output или с неизвестным видом: null', () => {
    expect(buildShareModel({ ...SOURCES.daily, output: null }, { link })).toBeNull();
    expect(buildShareModel({ ...SOURCES.daily, kind: 'unknown' }, { link })).toBeNull();
    expect(buildShareModel({ ...SOURCES.daily, input: {} }, { link })).toBeNull();
  });
});
