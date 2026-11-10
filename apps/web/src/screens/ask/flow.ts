import { ReadingText, type QuestionResponse, type ReadingKind } from '@ezokot/contracts';
import { ApiRequestError } from '../../api/client';
import { toPortraitError, type PortraitError } from '../portrait/flow';

export type AskStep =
  | { step: 'form' }
  | { step: 'asking' }
  /** Запретная тема или кризис (422). При кризисе никаких покупок, только телефон доверия. */
  | { step: 'refused'; message: string; refusal: ReadingText | null; crisis: boolean }
  | { step: 'options'; res: QuestionResponse }
  | { step: 'error'; error: PortraitError };

/** Ошибка `POST /questions` → шаг экрана. */
export function askStepFromError(err: unknown): AskStep {
  if (err instanceof ApiRequestError && err.code === 'safety_refused') {
    const r = ReadingText.safeParse(err.extra.refusal);
    return {
      step: 'refused',
      message: err.message,
      refusal: r.success ? r.data : null,
      crisis: err.extra.crisis === true,
    };
  }
  return { step: 'error', error: toPortraitError(err) };
}

/** Телефон доверия из business-processes.md 2.9 (бесплатно по РФ). */
export const CRISIS_PHONE = '8-800-2000-122';

/** Примеры вопросов под полем ввода. */
export const ASK_EXAMPLES = ['Он мне напишет?', 'Возьмут ли меня на работу?'] as const;

export interface AskOptionView {
  kind: ReadingKind;
  title: string;
  subtitle: string;
  /** Цена с сервера; для хорара, если сервер его не предложил, цена каталога для показа. */
  stars: number;
  free: boolean;
  /** Сколько купленных кредитов этого вида на балансе. */
  credits: number;
  /** Хорар: выделен как премиум. */
  premium: boolean;
  /** false: сервер этот вариант не предложил, кнопка ведёт на тост. */
  available: boolean;
}

const COPY: Partial<Record<ReadingKind, { title: string; subtitle: string; credit: string }>> = {
  yesno: { title: 'Да или нет', subtitle: 'Одна карта, короткий ответ.', credit: 'yesno' },
  tarot3: { title: 'Три карты', subtitle: 'Было, сейчас, будет. Быстро.', credit: 'tarot3' },
  tarot5: {
    title: 'Что он думает',
    subtitle: 'Пять карт: мысли, чувства, действия, что мешает и итог.',
    credit: 'tarot5',
  },
  horary: {
    title: 'Точно, по звёздам',
    subtitle: 'Карта неба на минуту вопроса. Да, нет и когда.',
    credit: 'horary',
  },
};

/**
 * Варианты ответа на вопрос в порядке сервера, хорар всегда последним и премиумом.
 * Если сервер хорар не предложил, он виден с ценой каталога, но недоступен.
 */
export function optionViews(
  res: QuestionResponse,
  balances: Readonly<Record<string, number>> | undefined,
  horaryCatalogStars: number,
): AskOptionView[] {
  const credits = (kind: ReadingKind) => {
    const c = COPY[kind]?.credit;
    const n = c ? balances?.[c] : undefined;
    return typeof n === 'number' && n > 0 ? n : 0;
  };
  const out: AskOptionView[] = [];
  for (const o of res.options) {
    const copy = COPY[o.kind];
    if (!copy || o.kind === 'horary') continue;
    out.push({
      kind: o.kind,
      title: copy.title,
      subtitle: copy.subtitle,
      stars: o.stars,
      free: o.free,
      credits: o.has_credit ? Math.max(1, credits(o.kind)) : 0,
      premium: false,
      available: true,
    });
  }
  const horary = res.options.find((o) => o.kind === 'horary');
  const h = COPY.horary;
  if (h) {
    out.push({
      kind: 'horary',
      title: h.title,
      subtitle: h.subtitle,
      stars: horary?.stars ?? horaryCatalogStars,
      free: false,
      credits: horary?.has_credit ? Math.max(1, credits('horary')) : credits('horary'),
      premium: true,
      available: horary !== undefined,
    });
  }
  return out;
}

/** «2 вопроса», «5 вопросов». */
export function questionsWord(n: number): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return `${n} вопросов`;
  if (b === 1) return `${n} вопрос`;
  if (b >= 2 && b <= 4) return `${n} вопроса`;
  return `${n} вопросов`;
}

/** Подпись кнопки «Спросить» под выбранным вариантом. */
export function askButtonLabel(o: AskOptionView): string {
  if (o.premium)
    return o.credits > 0 ? 'Спросить звёзды · кредит' : `Спросить звёзды · ${o.stars} ★`;
  if (o.free) return 'Спросить бесплатно';
  if (o.credits > 0) return 'Спросить · кредит';
  return `Спросить за ${o.stars} ★`;
}
