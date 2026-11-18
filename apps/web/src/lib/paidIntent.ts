import type { CreateReadingRequest } from '@ezokot/contracts';
import { newIdempotencyKey } from './idempotency';

/**
 * Намерение купить расклад: один `idempotency_key` на «этот вид для этого вопроса». Ключ живёт в
 * localStorage до успешного `POST /readings`: двойной тап, повтор после оплаты и перезапуск
 * приложения шлют тот же ключ, и сервер не создаст второй reading и не спишет второй кредит.
 * Отметка «оплачено» нужна, чтобы после оплаты не открыть второй инвойс, пока вебхук в пути.
 */

export type ReadingIntent = Omit<CreateReadingRequest, 'idempotency_key'>;

export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

interface Stored {
  key: string;
  /** Когда ключ создан, мс. */
  at: number;
  /** Когда Telegram сказал `paid`, мс. */
  paidAt?: number;
}

const PREFIX = 'ezokot:intent:';
/** Отметка оплаты по SKU: общая для всех намерений этого SKU. */
const SKU_PREFIX = 'ezokot:paid-sku:';
/** Брошенный ключ (не дошло до успеха) живёт сутки, потом начинаем заново. */
export const INTENT_TTL_MS = 24 * 60 * 60 * 1000;
/** Сколько после оплаты ждём кредит, не открывая новый инвойс. */
export const PAID_GRACE_MS = 15 * 60 * 1000;

export function intentId(i: ReadingIntent): string {
  const base = `${i.kind}:${i.question_id ?? '-'}:${i.parent_id ?? '-'}`;
  // Совместимость: намерение на конкретную пару (у старых видов ключ прежний).
  if (i.pair_id) return `${base}:${i.pair_id}`;
  // Натальная карта: своё намерение на каждую карту, иначе ключ первой карты вернул бы её же.
  if (i.natal)
    return `${base}:${i.natal.birth_date}|${i.natal.birth_time ?? '-'}|${i.natal.city_id}`;
  return base;
}

function parse(raw: string | null): Stored | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Stored>;
    if (typeof v.key !== 'string' || typeof v.at !== 'number') return null;
    return { key: v.key, at: v.at, ...(typeof v.paidAt === 'number' ? { paidAt: v.paidAt } : {}) };
  } catch {
    return null;
  }
}

export function createIntentStore(
  kv: KeyValue,
  now: () => number = Date.now,
  makeKey: () => string = newIdempotencyKey,
) {
  const read = (id: string): Stored | null => {
    const s = parse(kv.get(PREFIX + id));
    if (s && now() - s.at > INTENT_TTL_MS) {
      kv.remove(PREFIX + id);
      return null;
    }
    return s;
  };
  const write = (id: string, s: Stored) => kv.set(PREFIX + id, JSON.stringify(s));

  return {
    /** Ключ намерения: сохранённый или новый (сразу сохраняем). */
    key(id: string): string {
      const s = read(id);
      if (s) return s.key;
      const fresh: Stored = { key: makeKey(), at: now() };
      write(id, fresh);
      return fresh.key;
    },
    markPaid(id: string): void {
      const s = read(id);
      if (s) write(id, { ...s, paidAt: now() });
    },
    /** Оплата по этому намерению прошла недавно: ждём кредит, второй инвойс не открываем. */
    paidRecently(id: string): boolean {
      const p = read(id)?.paidAt;
      return p !== undefined && now() - p < PAID_GRACE_MS;
    },
    clear(id: string): void {
      kv.remove(PREFIX + id);
    },
    /**
     * Оплата по SKU: кредит кладётся на баланс, а не на вопрос. Сменила вопрос (новый
     * `question_id` → новое намерение), пока вебхук в пути: второй инвойс не открываем.
     */
    markPaidSku(sku: string): void {
      kv.set(SKU_PREFIX + sku, String(now()));
    },
    paidSkuRecently(sku: string): boolean {
      const raw = kv.get(SKU_PREFIX + sku);
      const at = raw === null ? NaN : Number(raw);
      if (!Number.isFinite(at)) return false;
      if (now() - at >= PAID_GRACE_MS) {
        kv.remove(SKU_PREFIX + sku);
        return false;
      }
      return true;
    },
    /** Кредит по SKU дошёл и потрачен: дальше по нему снова обычная оплата. */
    clearPaidSku(sku: string): void {
      kv.remove(SKU_PREFIX + sku);
    },
  };
}

export type IntentStore = ReturnType<typeof createIntentStore>;

/** localStorage, а где его нет (приватный режим, старый WebView) — память на время запуска. */
export function browserKeyValue(): KeyValue {
  const mem = new Map<string, string>();
  const ls = (): Storage | null => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  };
  return {
    get(k) {
      try {
        return ls()?.getItem(k) ?? mem.get(k) ?? null;
      } catch {
        return mem.get(k) ?? null;
      }
    },
    set(k, v) {
      mem.set(k, v);
      try {
        ls()?.setItem(k, v);
      } catch {
        // переполнено или запрещено: остаётся копия в памяти
      }
    },
    remove(k) {
      mem.delete(k);
      try {
        ls()?.removeItem(k);
      } catch {
        // нет доступа к хранилищу
      }
    },
  };
}
