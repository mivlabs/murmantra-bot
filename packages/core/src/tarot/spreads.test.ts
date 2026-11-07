import { describe, expect, it } from 'vitest';
import { SPREADS, getSpread } from './spreads';

describe('spreads', () => {
  it('число позиций', () => {
    expect(getSpread('daily_card').positions).toHaveLength(1);
    expect(getSpread('yesno').positions).toHaveLength(1);
    expect(getSpread('tarot3').positions).toHaveLength(3);
    expect(getSpread('tarot5').positions).toHaveLength(5);
    expect(getSpread('tarot7').positions).toHaveLength(7);
  });
  it('названия позиций по ТЗ', () => {
    expect(getSpread('daily_card').positions[0]?.name_ru).toBe('Энергия дня');
    expect(getSpread('tarot3').positions.map((p) => p.name_ru)).toEqual([
      'Прошлое',
      'Настоящее',
      'Будущее',
    ]);
    expect(getSpread('tarot5').title_ru).toBe('Что он думает');
    expect(getSpread('tarot5').positions.map((p) => p.name_ru)).toEqual([
      'Мысли',
      'Чувства',
      'Действия',
      'Что мешает',
      'Итог',
    ]);
  });
  it('ключи позиций уникальны внутри расклада; tarot7 не в MVP', () => {
    for (const s of Object.values(SPREADS)) {
      expect(new Set(s.positions.map((p) => p.key)).size).toBe(s.positions.length);
    }
    expect(SPREADS.tarot7.mvp).toBe(false);
    expect(SPREADS.tarot3.mvp).toBe(true);
  });
});
