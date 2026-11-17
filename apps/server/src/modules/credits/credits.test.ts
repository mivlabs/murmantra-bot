import { describe, expect, it } from 'vitest';
import { unusedOfGrant } from './credits';

describe('unusedOfGrant', () => {
  it('один пакет: остаток равен балансу, но не больше пакета', () => {
    expect(unusedOfGrant([{ id: 1, amount: 3 }], 2, 1)).toBe(2);
    expect(unusedOfGrant([{ id: 1, amount: 3 }], 5, 1)).toBe(3);
    expect(unusedOfGrant([{ id: 1, amount: 3 }], 0, 1)).toBe(0);
  });

  it('баланс в минусе не уходит ниже нуля', () => {
    expect(unusedOfGrant([{ id: 1, amount: 3 }], -2, 1)).toBe(0);
  });

  it('тратится сначала старое: баланс держат новые начисления', () => {
    const grants = [
      { id: 1, amount: 3 }, // старый пакет
      { id: 2, amount: 1 }, // новее
    ];
    // Потрачен 1 из 4: он ушёл из старого пакета.
    expect(unusedOfGrant(grants, 3, 1)).toBe(2);
    expect(unusedOfGrant(grants, 3, 2)).toBe(1);
    // Потрачено 3: старый пакет почти исчерпан.
    expect(unusedOfGrant(grants, 1, 1)).toBe(0);
    expect(unusedOfGrant(grants, 1, 2)).toBe(1);
  });

  it('неизвестное начисление: 0', () => {
    expect(unusedOfGrant([{ id: 1, amount: 3 }], 3, 9)).toBe(0);
  });
});
