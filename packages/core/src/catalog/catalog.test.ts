import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  CREDIT_KINDS,
  DEFAULT_SKU_FOR_CREDIT,
  FREE_LIMITS,
  READING_CREDIT_KIND,
  READING_KINDS,
  SKU_IDS,
  SKUS_ON_SALE,
  getSku,
  isOnSale,
  isSkuId,
} from './index';

describe('catalog', () => {
  it('у каждого SKU id совпадает с ключом, цена и кредиты положительные целые', () => {
    for (const id of SKU_IDS) {
      const sku = CATALOG[id];
      expect(sku.id).toBe(id);
      expect(Number.isInteger(sku.stars) && sku.stars > 0).toBe(true);
      expect(Number.isInteger(sku.credits) && sku.credits > 0).toBe(true);
      expect(CREDIT_KINDS).toContain(sku.creditKind);
      expect(sku.title_ru.length).toBeGreaterThan(0);
      // Лимиты createInvoiceLink: title 1–32, description 1–255.
      expect(sku.title_ru.length).toBeLessThanOrEqual(32);
      expect(sku.description_ru.length).toBeGreaterThan(0);
      expect(sku.description_ru.length).toBeLessThanOrEqual(255);
    }
    expect(Object.keys(CATALOG).sort()).toEqual([...SKU_IDS].sort());
  });

  it('цены и состав из business-processes.md раздел 1', () => {
    const table = SKU_IDS.map((id) => {
      const s = getSku(id);
      return [id, s.stars, s.creditKind, s.credits];
    });
    expect(table).toEqual([
      ['yesno_extra', 15, 'yesno', 1],
      ['tarot3', 25, 'tarot3', 1],
      ['tarot_he_thinks', 50, 'tarot5', 1],
      ['followup5', 20, 'followup', 5],
      ['matrix_full', 99, 'matrix_full', 1],
      ['compat_full', 75, 'compat', 1],
      ['horary1', 75, 'horary', 1],
      ['horary3', 179, 'horary', 3],
    ]);
  });

  it('v2-позиций в каталоге нет', () => {
    expect(isSkuId('tarot7_relations')).toBe(false);
    expect(isSkuId('week_unlimited')).toBe(false);
    expect(isSkuId('tarot3')).toBe(true);
  });

  it('каждый вид кредита можно купить, и дефолтный SKU даёт именно его', () => {
    for (const kind of CREDIT_KINDS) {
      expect(getSku(DEFAULT_SKU_FOR_CREDIT[kind]).creditKind).toBe(kind);
      expect(SKU_IDS.some((id) => CATALOG[id].creditKind === kind)).toBe(true);
    }
  });

  it('соответствие reading_kind → credit_kind полное', () => {
    expect(Object.keys(READING_CREDIT_KIND).sort()).toEqual([...READING_KINDS].sort());
    for (const kind of READING_KINDS) {
      const c = READING_CREDIT_KIND[kind];
      if (c !== null) expect(CREDIT_KINDS).toContain(c);
    }
    expect(READING_CREDIT_KIND.daily_card).toBeNull();
    expect(READING_CREDIT_KIND.matrix_portrait).toBeNull();
    expect(READING_CREDIT_KIND.compat_teaser).toBeNull();
    expect(READING_CREDIT_KIND.tarot5).toBe('tarot5');
    expect(READING_CREDIT_KIND.compat_full).toBe('compat');
  });

  it('в продаже все SKU MVP, включая совместимость', () => {
    expect([...SKUS_ON_SALE].sort()).toEqual(
      [
        'followup5',
        'matrix_full',
        'compat_full',
        'tarot3',
        'tarot_he_thinks',
        'yesno_extra',
        'horary1',
        'horary3',
      ].sort(),
    );
    for (const id of SKUS_ON_SALE) expect(isSkuId(id)).toBe(true);
    expect(isOnSale('horary1')).toBe(true);
    expect(isOnSale('horary3')).toBe(true);
    expect(isOnSale('compat_full')).toBe(true);
    expect(isOnSale('nope')).toBe(false);
    expect(isOnSale('tarot3')).toBe(true);
  });

  it('бесплатные лимиты', () => {
    expect(FREE_LIMITS).toEqual({
      dailyCardPerDay: 1,
      yesnoPerDay: 1,
      matrixPortraitTotal: 1,
      freeGenerationsPerDay: 5,
      followupsPerParent: 5,
    });
  });
});
