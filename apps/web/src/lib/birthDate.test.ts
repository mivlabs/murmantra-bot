import { describe, expect, it } from 'vitest';
import { checkBirthDate, digitsOnly, isoToParts, maxBirthDate, parsePastedDate } from './birthDate';

const now = new Date('2026-11-10T12:00:00Z');
const check = (day: string, month: string, year: string) =>
  checkBirthDate({ day, month, year }, now);

describe('checkBirthDate', () => {
  it('собирает ISO с ведущими нулями', () => {
    expect(check('4', '3', '2001')).toEqual({ ok: true, iso: '2001-03-04' });
    expect(check('14', '03', '1990')).toEqual({ ok: true, iso: '1990-03-14' });
  });
  it('неполная дата', () => {
    expect(check('', '03', '1990').ok).toBe(false);
    expect(check('14', '03', '199').ok).toBe(false);
    expect(check('00', '03', '1990').ok).toBe(false);
  });
  it('несуществующая дата', () => {
    const r = check('31', '02', '2001');
    expect(r).toEqual({ ok: false, error: 'Такой даты не существует, проверь число и месяц' });
    expect(check('29', '02', '2000').ok).toBe(true);
    expect(check('12', '13', '2000').ok).toBe(false);
  });
  it('границы как на сервере: не раньше 1930 и не младше 10 лет', () => {
    expect(check('31', '12', '1929').ok).toBe(false);
    expect(check('01', '01', '1930').ok).toBe(true);
    expect(maxBirthDate(now)).toBe('2016-11-10');
    expect(check('10', '11', '2016').ok).toBe(true);
    expect(check('11', '11', '2016').ok).toBe(false);
  });
});

describe('ввод', () => {
  it('digitsOnly режет нецифры и длину', () => {
    expect(digitsOnly('1a2b3', 2)).toBe('12');
    expect(digitsOnly('20011', 4)).toBe('2001');
  });
  it('parsePastedDate понимает частые форматы', () => {
    expect(parsePastedDate('14.03.2001')).toEqual({ day: '14', month: '03', year: '2001' });
    expect(parsePastedDate('4/3/2001')).toEqual({ day: '04', month: '03', year: '2001' });
    expect(parsePastedDate('2001-03-14')).toEqual({ day: '14', month: '03', year: '2001' });
    expect(parsePastedDate('14')).toBeNull();
  });
  it('isoToParts', () => {
    expect(isoToParts('2001-03-14')).toEqual({ day: '14', month: '03', year: '2001' });
    expect(isoToParts(null)).toEqual({ day: '', month: '', year: '' });
  });
});
