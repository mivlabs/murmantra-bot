import { describe, expect, it } from 'vitest';
import { cityLabel, citySubtitle } from './cities';

describe('cityLabel', () => {
  it('регион различает тёзок, страна вне России', () => {
    expect(cityLabel({ name_ru: 'Кировск', country: 'RU', admin1_ru: 'Мурманская область' })).toBe(
      'Кировск, Мурманская область',
    );
    expect(cityLabel({ name_ru: 'Москва', country: 'RU', admin1_ru: null })).toBe('Москва');
    expect(cityLabel({ name_ru: 'Москва', country: 'RU', admin1_ru: 'Москва' })).toBe('Москва');
    expect(cityLabel({ name_ru: 'Алматы', country: 'KZ', admin1_ru: null })).toBe(
      'Алматы, Казахстан',
    );
    expect(citySubtitle({ name_ru: 'Минск', country: 'BY', admin1_ru: 'Минская область' })).toBe(
      'Минская область, Беларусь',
    );
  });
});
