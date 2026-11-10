import { ReadingText, type QuestionResponse, type Reading } from '@ezokot/contracts';
import { ApiRequestError } from '../../api/client';
import { toPortraitError, type PortraitError } from '../portrait/flow';

/** Короткий ввод для «да или нет»: длиннее не нужно, сервер всё равно держит свой лимит. */
export const YESNO_MAX = 200;

export type YesNoStep =
  | { step: 'form' }
  | { step: 'asking' }
  /** Вопрос открытый: да/нет к нему не подходит. */
  | { step: 'not_yesno' }
  | { step: 'refused'; message: string; refusal?: ReadingText }
  /** Кредита нет: заглушка paywall (оплату подключит кусок 14). */
  | { step: 'paywall'; stars: number; sku: string; invoiceUrl: string | null }
  | { step: 'creating' }
  | { step: 'result'; reading: Reading }
  | { step: 'error'; error: PortraitError };

export interface YesNoOffer {
  questionId: string;
  stars: number;
  free: boolean;
  hasCredit: boolean;
}

/** Есть ли «да/нет» среди вариантов ответа (сервер даёт его только на закрытый вопрос). */
export function yesNoOffer(res: QuestionResponse): YesNoOffer | null {
  const o = res.options.find((x) => x.kind === 'yesno');
  if (!o) return null;
  return { questionId: res.question_id, stars: o.stars, free: o.free, hasCredit: o.has_credit };
}

/** Ошибка `POST /questions` или `POST /readings` → шаг экрана. */
export function stepFromError(err: unknown, stars: number): YesNoStep {
  if (err instanceof ApiRequestError) {
    if (err.code === 'payment_required') {
      const sku = typeof err.extra.sku === 'string' ? err.extra.sku : 'yesno_extra';
      const url = typeof err.extra.invoice_url === 'string' ? err.extra.invoice_url : null;
      return { step: 'paywall', stars, sku, invoiceUrl: url };
    }
    if (err.code === 'safety_refused') {
      const r = ReadingText.safeParse(err.extra.refusal);
      return { step: 'refused', message: err.message, ...(r.success ? { refusal: r.data } : {}) };
    }
  }
  return { step: 'error', error: toPortraitError(err) };
}
