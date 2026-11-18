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
  STOCK_KINDS,
  WELCOME_GIFT,
  getSku,
  isOnSale,
  isSkuId,
  packsFor,
  stockTotal,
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

  it('цены и состав из business-processes.md раздел 1 (реконцепт «Личный альманах»)', () => {
    const table = SKU_IDS.map((id) => {
      const s = getSku(id);
      return [id, s.stars, s.creditKind, s.credits];
    });
    expect(table).toEqual([
      ['tarot3', 25, 'tarot3', 1],
      ['tarot3_start', 50, 'tarot3', 3],
      ['tarot3_x5', 99, 'tarot3', 5],
      ['tarot_he_thinks', 50, 'tarot5', 1],
      ['followup5', 20, 'followup', 5],
      ['matrix_full', 99, 'matrix_full', 1],
      ['compat_full', 75, 'compat', 1],
      ['horary1', 75, 'horary', 1],
      ['horary3', 179, 'horary', 3],
      ['natal_full', 499, 'natal', 1],
    ]);
  });

  it('платного «да/нет» нет: ни SKU, ни вида кредита', () => {
    expect(isSkuId('yesno_extra')).toBe(false);
    expect(isOnSale('yesno_extra')).toBe(false);
    expect((CREDIT_KINDS as readonly string[]).includes('yesno')).toBe(false);
    expect(READING_CREDIT_KIND.yesno).toBeNull();
  });

  it('стартовый набор помечен как первая покупка, остальные SKU нет', () => {
    expect(SKU_IDS.filter((id) => CATALOG[id].firstPurchaseOnly)).toEqual(['tarot3_start']);
  });

  it('пакет дешевле поштучной покупки', () => {
    const perUnit = (id: (typeof SKU_IDS)[number]) => CATALOG[id].stars / CATALOG[id].credits;
    expect(perUnit('tarot3_start')).toBeLessThan(perUnit('tarot3_x5'));
    expect(perUnit('tarot3_x5')).toBeLessThan(perUnit('tarot3'));
    expect(perUnit('horary3')).toBeLessThan(perUnit('horary1'));
  });

  it('талон покупки: первая покупка ведёт к стартовому набору, повторная к пакету', () => {
    expect(packsFor('tarot3', { firstPurchase: true })).toEqual({
      skus: ['tarot3', 'tarot3_start', 'tarot3_x5'],
      preferred: 'tarot3_start',
    });
    expect(packsFor('tarot3', { firstPurchase: false })).toEqual({
      skus: ['tarot3', 'tarot3_x5'],
      preferred: 'tarot3_x5',
    });
    for (const first of [true, false]) {
      expect(packsFor('horary', { firstPurchase: first })).toEqual({
        skus: ['horary1', 'horary3'],
        preferred: 'horary3',
      });
      expect(packsFor('compat', { firstPurchase: first })).toEqual({
        skus: ['compat_full'],
        preferred: 'compat_full',
      });
    }
    for (const kind of CREDIT_KINDS) {
      for (const first of [true, false]) {
        const offer = packsFor(kind, { firstPurchase: first });
        expect(offer.skus).toContain(offer.preferred);
        for (const id of offer.skus) {
          expect(CATALOG[id].creditKind).toBe(kind);
          expect(isOnSale(id)).toBe(true);
          if (!first) expect(CATALOG[id].firstPurchaseOnly ?? false).toBe(false);
        }
      }
    }
  });

  it('запас: сумма раскладов на вопрос, без уточнений и разборов', () => {
    expect(STOCK_KINDS).toEqual(['tarot3', 'tarot5', 'horary']);
    expect(stockTotal(undefined)).toBe(0);
    expect(stockTotal({})).toBe(0);
    expect(stockTotal({ tarot3: 2, tarot5: 1, horary: 3, followup: 5, compat: 1 })).toBe(6);
    expect(stockTotal({ tarot3: -1, horary: 1 })).toBe(1);
  });

  it('подарок к первому листку: один расклад на три карты', () => {
    expect(WELCOME_GIFT).toEqual({ creditKind: 'tarot3', amount: 1 });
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
        'tarot3_start',
        'tarot3_x5',
        'tarot_he_thinks',
        'horary1',
        'horary3',
        'natal_full',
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
