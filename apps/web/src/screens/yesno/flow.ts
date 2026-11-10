import type { QuestionResponse, Reading, ReadingText } from '@ezokot/contracts';
import { askStepFromError } from '../ask/flow';
import { toPortraitError, type PortraitError } from '../portrait/flow';

/** Короткий ввод для «да или нет»: длиннее не нужно, сервер всё равно держит свой лимит. */
export const YESNO_MAX = 200;

export type YesNoStep =
  | { step: 'form' }
  | { step: 'asking' }
  /** Вопрос открытый: да/нет к нему не подходит. */
  | { step: 'not_yesno' }
  | { step: 'refused'; message: string; refusal: ReadingText | null; crisis: boolean }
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

/**
 * Ошибка `POST /questions` или `POST /readings` → шаг экрана. 402 сюда не доходит: его
 * разбирает `usePaidReading` (шторка и оплата).
 */
export function stepFromError(err: unknown): YesNoStep {
  const s = askStepFromError(err);
  return s.step === 'refused' ? s : { step: 'error', error: toPortraitError(err) };
}
