import type { Reading, ReadingResponse } from '@ezokot/contracts';
import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../api/client';
import type { InvoiceResult } from '../app/telegram';
import { createIntentStore, PAID_GRACE_MS, type KeyValue } from './paidIntent';
import { PAID_RETRY_DELAYS, runPaidReading, type PaidDeps } from './paidReading';

const QID = '00000000-0000-4000-8000-000000000001';

const reading = (id = '00000000-0000-4000-8000-0000000000aa'): Reading => ({
  id,
  kind: 'tarot3',
  status: 'pending',
  source: 'credit',
  question_id: QID,
  parent_id: null,
  input: {},
  output: null,
  is_fallback: false,
  created_at: '2026-11-10T10:00:00Z',
  completed_at: null,
});

const e402 = (invoice_url: string | null = 'https://t.me/$inv') =>
  new ApiRequestError(402, 'payment_required', 'Нужна оплата', { sku: 'tarot3', invoice_url });

function memKv(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

/**
 * Сервер-мок: после оплаты кредит появляется на балансе через `creditLag` опросов `/me`
 * (вебхук в пути); один ключ → один reading.
 */
function setup(opts: { invoice?: InvoiceResult; creditLag?: number; credit?: boolean } = {}) {
  let clock = 1_000_000;
  const kv = memKv();
  let keyN = 0;
  const store = createIntentStore(
    kv,
    () => clock,
    () => `key-${++keyN}-abcdef`,
  );
  let credits = opts.credit ? 1 : 0;
  let pending = 0;
  let lag = 0;
  const byKey = new Map<string, Reading>();
  const consumed: string[] = [];
  const bodies: { idempotency_key: string }[] = [];
  const deps: PaidDeps & { events: string[] } = {
    events: [],
    store,
    createReading: vi.fn(async (body) => {
      bodies.push(body);
      const prev = byKey.get(body.idempotency_key);
      if (prev) return { reading: prev } satisfies ReadingResponse;
      if (credits <= 0) throw e402();
      credits -= 1;
      consumed.push(body.idempotency_key);
      const r = reading(`00000000-0000-4000-8000-${String(byKey.size + 1).padStart(12, '0')}`);
      byKey.set(body.idempotency_key, r);
      return { reading: r };
    }),
    createOrder: vi.fn(async () => ({ invoice_url: 'https://t.me/$order' })),
    openInvoice: vi.fn(async () => {
      const st = opts.invoice ?? 'paid';
      if (st === 'paid') {
        pending += 1;
        lag = opts.creditLag ?? 0;
      }
      return st;
    }),
    fetchBalances: vi.fn(async (): Promise<Record<string, number>> => {
      if (pending > 0) {
        if (lag > 0) lag -= 1;
        else {
          credits += pending;
          pending = 0;
        }
      }
      return credits > 0 ? { tarot3: credits } : {};
    }),
    sleep: vi.fn(async (ms: number) => void (clock += ms)),
    track: vi.fn((name: string) => void deps.events.push(name)),
    onBalanceChanged: vi.fn(),
  };
  return {
    deps,
    kv,
    bodies,
    consumed,
    tick: (ms: number) => void (clock += ms),
  };
}

const intent = { kind: 'tarot3' as const, question_id: QID };

describe('runPaidReading', () => {
  it('есть кредит: один POST, без инвойса, ключ очищен', async () => {
    const s = setup({ credit: true });
    const out = await runPaidReading(s.deps, intent);
    expect(out.status).toBe('created');
    expect(s.deps.openInvoice).not.toHaveBeenCalled();
    expect(s.kv.data.size).toBe(0);
  });

  it('402 → инвойс → paid → тот же POST с тем же ключом', async () => {
    const s = setup();
    const out = await runPaidReading(s.deps, intent);
    expect(out.status).toBe('created');
    expect(s.deps.openInvoice).toHaveBeenCalledWith('https://t.me/$inv');
    expect(s.bodies).toHaveLength(2);
    expect(new Set(s.bodies.map((b) => b.idempotency_key)).size).toBe(1);
    expect(s.consumed).toHaveLength(1);
    expect(s.deps.events).toEqual(['paywall_shown', 'invoice_opened']);
  });

  it('вебхук опаздывает: повторяет POST с паузами, второй инвойс не открывает', async () => {
    const s = setup({ creditLag: 3 });
    const out = await runPaidReading(s.deps, intent);
    expect(out.status).toBe('created');
    expect(s.deps.openInvoice).toHaveBeenCalledTimes(1);
    expect(s.deps.sleep).toHaveBeenCalledTimes(4);
    expect(s.deps.fetchBalances).toHaveBeenCalledTimes(4);
    // Пока кредита нет, POST не повторяем: один до оплаты и один, когда кредит дошёл.
    expect(s.bodies).toHaveLength(2);
    expect(s.consumed).toHaveLength(1);
  });

  it('сменила вопрос после paid без кредита: тот же SKU, второй инвойс не открывается', async () => {
    const s = setup({ creditLag: PAID_RETRY_DELAYS.length + 2 });
    const a = await runPaidReading(s.deps, intent);
    expect(a.status).toBe('awaiting');
    const other = { kind: 'tarot3' as const, question_id: '00000000-0000-4000-8000-000000000002' };
    const b = await runPaidReading(s.deps, other);
    expect(b.status).toBe('created');
    expect(s.deps.openInvoice).toHaveBeenCalledTimes(1);
    expect(s.consumed).toHaveLength(1);
  });

  it('кредит по SKU потрачен: следующая покупка снова открывает инвойс', async () => {
    const s = setup({ creditLag: 1 });
    expect((await runPaidReading(s.deps, intent)).status).toBe('created');
    const other = { kind: 'tarot3' as const, question_id: '00000000-0000-4000-8000-000000000003' };
    const out = await runPaidReading(s.deps, other);
    expect(out.status).toBe('created');
    expect(s.deps.openInvoice).toHaveBeenCalledTimes(2);
  });

  it('кредит так и не дошёл → awaiting; следующий запуск ждёт, а не платит снова', async () => {
    const s = setup({ creditLag: PAID_RETRY_DELAYS.length + 2 });
    expect((await runPaidReading(s.deps, intent)).status).toBe('awaiting');
    const out = await runPaidReading(s.deps, intent);
    expect(out.status).toBe('created');
    expect(s.deps.openInvoice).toHaveBeenCalledTimes(1);
    expect(new Set(s.bodies.map((b) => b.idempotency_key)).size).toBe(1);
  });

  it('через 15 минут после оплаты без кредита снова предлагает оплату', async () => {
    const s = setup({ creditLag: 100 });
    await runPaidReading(s.deps, intent);
    s.tick(PAID_GRACE_MS + 1);
    await runPaidReading(s.deps, intent);
    expect(s.deps.openInvoice).toHaveBeenCalledTimes(2);
  });

  it('перезапуск после оплаты: кредит на балансе, ключ из хранилища, без инвойса', async () => {
    const s = setup({ creditLag: 100 });
    await runPaidReading(s.deps, intent);
    // «Закрыла приложение»: новый store поверх того же localStorage, вебхук дошёл.
    const again = setup({ credit: true });
    const store = createIntentStore(s.kv, () => 1_000_000 + 60_000);
    const out = await runPaidReading({ ...again.deps, store }, intent);
    expect(out.status).toBe('created');
    expect(again.deps.openInvoice).not.toHaveBeenCalled();
    expect(again.bodies[0]?.idempotency_key).toBe(s.bodies[0]?.idempotency_key);
  });

  it('отмена окна оплаты → cancelled и paywall_cancelled, ключ сохранён', async () => {
    const s = setup({ invoice: 'cancelled' });
    const out = await runPaidReading(s.deps, intent);
    expect(out).toEqual({ status: 'cancelled', sku: 'tarot3' });
    expect(s.deps.events).toEqual(['paywall_shown', 'invoice_opened', 'paywall_cancelled']);
    expect(s.kv.data.size).toBe(1);
    expect(s.consumed).toHaveLength(0);
  });

  it('failed → failed, без повторов', async () => {
    const s = setup({ invoice: 'failed' });
    expect((await runPaidReading(s.deps, intent)).status).toBe('failed');
    expect(s.bodies).toHaveLength(1);
  });

  it('шторка выбрала пакет horary3: свой заказ вместо ссылки из 402, ждём кредит horary', async () => {
    const s = setup();
    let paid = false;
    const deps: PaidDeps = {
      ...s.deps,
      createReading: vi.fn(async () => {
        if (!paid) {
          throw new ApiRequestError(402, 'payment_required', 'Нужна оплата', {
            sku: 'horary1',
            invoice_url: 'https://t.me/$h1',
          });
        }
        return { reading: { ...reading(), kind: 'horary' as const }, duplicate: false };
      }),
      openInvoice: vi.fn(async () => {
        paid = true;
        return 'paid' as const;
      }),
      fetchBalances: vi.fn(async (): Promise<Record<string, number>> =>
        paid ? { horary: 3 } : {},
      ),
    };
    const confirm = vi.fn(async () => ({ sku: 'horary3' as const }));
    const out = await runPaidReading(deps, { kind: 'horary', question_id: QID }, { confirm });
    expect(confirm).toHaveBeenCalledWith({ sku: 'horary1', stars: 75 });
    expect(deps.createOrder).toHaveBeenCalledWith('horary3');
    expect(deps.openInvoice).toHaveBeenCalledWith('https://t.me/$order');
    expect(out).toMatchObject({ status: 'created', duplicate: false });
  });

  it('оплатила пакет, кредит в пути: 402 по horary1 на другой вопрос не открывает инвойс', async () => {
    const s = setup();
    const deps: PaidDeps = {
      ...s.deps,
      createReading: vi.fn(async () => {
        throw new ApiRequestError(402, 'payment_required', 'Нужна оплата', {
          sku: 'horary1',
          invoice_url: 'https://t.me/$h1',
        });
      }),
      fetchBalances: vi.fn(async () => ({})),
    };
    const confirm = vi.fn(async () => ({ sku: 'horary3' as const }));
    const a = await runPaidReading(deps, { kind: 'horary', question_id: QID }, { confirm });
    expect(a.status).toBe('awaiting');
    const b = await runPaidReading(
      deps,
      { kind: 'horary', question_id: '00000000-0000-4000-8000-000000000009' },
      { confirm },
    );
    expect(b.status).toBe('awaiting');
    expect(deps.openInvoice).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('хорар-дубль: created с duplicate', async () => {
    const s = setup();
    const out = await runPaidReading(
      {
        ...s.deps,
        createReading: vi.fn(async () => ({ reading: reading(), duplicate: true })),
      },
      intent,
    );
    expect(out).toMatchObject({ status: 'created', duplicate: true });
  });

  it('шторка: «Не сейчас» → declined без инвойса', async () => {
    const s = setup();
    const confirm = vi.fn(async () => false);
    const out = await runPaidReading(s.deps, intent, { confirm });
    expect(out.status).toBe('declined');
    expect(confirm).toHaveBeenCalledWith({ sku: 'tarot3', stars: 25 });
    expect(s.deps.openInvoice).not.toHaveBeenCalled();
  });

  it('нет ссылки в 402 → POST /orders и инвойс по его ссылке', async () => {
    const s = setup();
    s.deps.createReading = vi.fn(async () => {
      throw e402(null);
    });
    s.deps.openInvoice = vi.fn(async () => 'cancelled' as const);
    await runPaidReading(s.deps, intent);
    expect(s.deps.createOrder).toHaveBeenCalledWith('tarot3');
    expect(s.deps.openInvoice).toHaveBeenCalledWith('https://t.me/$order');
  });

  it('другая ошибка API → error как есть', async () => {
    const s = setup();
    const err = new ApiRequestError(429, 'limit_reached', 'хватит');
    s.deps.createReading = vi.fn(async () => {
      throw err;
    });
    expect(await runPaidReading(s.deps, intent)).toEqual({ status: 'error', error: err });
  });
});

describe('createIntentStore', () => {
  it('ключ на намерение стабилен до clear и разный для разных вопросов', () => {
    const store = createIntentStore(memKv());
    const a = store.key('tarot3:q1:-');
    expect(store.key('tarot3:q1:-')).toBe(a);
    expect(store.key('tarot3:q2:-')).not.toBe(a);
    store.clear('tarot3:q1:-');
    expect(store.key('tarot3:q1:-')).not.toBe(a);
  });
  it('битая запись в хранилище → новый ключ', () => {
    const kv = memKv();
    kv.set('ezokot:intent:x', '{oops');
    expect(createIntentStore(kv).key('x')).toMatch(/^[A-Za-z0-9-]{8,}$/);
  });
});
