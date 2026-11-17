import { ReadingText, type QuestionResponse, type ReadingKind } from '@ezokot/contracts';
import { ApiRequestError } from '../../api/client';
import { plural, S } from '../../lib/text';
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
export const ASK_EXAMPLES: readonly string[] = S.home.ask_examples;

export interface AskOptionView {
  kind: ReadingKind;
  title: string;
  subtitle: string;
  /** Цена с сервера; для хорара, если сервер его не предложил, цена каталога для показа. */
  stars: number;
  free: boolean;
  /** Сколько купленных раскладов этого вида в запасе. */
  credits: number;
  /** Вопрос звёздам: ступень «всерьёз». */
  premium: boolean;
  /** false: сейчас так ответить нельзя, строка неактивна. */
  available: boolean;
}

const COPY: Partial<Record<ReadingKind, { title: string; subtitle: string; credit?: string }>> = {
  yesno: { title: S.ladder.one_title, subtitle: S.ladder.one_text },
  tarot3: { title: S.ladder.three_title, subtitle: S.ladder.three_text, credit: 'tarot3' },
  tarot5: { title: S.ladder.five_title, subtitle: S.ladder.five_text, credit: 'tarot5' },
  horary: { title: S.ladder.stars_title, subtitle: S.ladder.stars_text, credit: 'horary' },
};

/** Почему одной карты сейчас нет: бесплатная на сегодня потрачена или вопрос не «да или нет». */
export const YESNO_NOT_FIT = 'Для вопросов, на которые можно ответить «да» или «нет».';

/**
 * Лесенка «Как ответить»: одна карта, три карты, пять карт, звёзды. Цены и доступность даёт
 * сервер. Одна карта видна всегда: если сервер её не предложил, она неактивна с пояснением
 * (сегодня уже отвечала или вопрос открытый). Звёзды всегда последние; без варианта сервера
 * они видны с ценой каталога, но недоступны.
 */
export function optionViews(
  res: QuestionResponse,
  balances: Readonly<Record<string, number>> | undefined,
  horaryCatalogStars: number,
  /** `me.limits.yesno_free`: false, если бесплатная карта на сегодня потрачена. */
  yesnoFree?: boolean,
): AskOptionView[] {
  const credits = (kind: ReadingKind) => {
    const c = COPY[kind]?.credit;
    const n = c ? balances?.[c] : undefined;
    return typeof n === 'number' && n > 0 ? n : 0;
  };
  const out: AskOptionView[] = [];
  const one = COPY.yesno;
  if (one && !res.options.some((o) => o.kind === 'yesno')) {
    out.push({
      kind: 'yesno',
      title: one.title,
      subtitle: yesnoFree === false ? S.limits.yesno_used : YESNO_NOT_FIT,
      stars: 0,
      free: false,
      credits: 0,
      premium: false,
      available: false,
    });
  }
  for (const o of res.options) {
    const copy = COPY[o.kind];
    if (!copy || o.kind === 'horary') continue;
    const view: AskOptionView = {
      kind: o.kind,
      title: copy.title,
      subtitle: copy.subtitle,
      stars: o.stars,
      free: o.free,
      credits: o.has_credit ? Math.max(1, credits(o.kind)) : 0,
      premium: false,
      available: true,
    };
    // Одна карта всегда первая ступень, что бы ни прислал сервер.
    if (o.kind === 'yesno') out.unshift(view);
    else out.push(view);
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

/** Что выбрано по умолчанию: бесплатная карта, если она есть, иначе три карты. */
export function defaultOption(options: readonly AskOptionView[]): ReadingKind | null {
  const pick =
    options.find((o) => o.available && o.free) ??
    options.find((o) => o.available && o.kind === 'tarot3') ??
    options.find((o) => o.available);
  return pick?.kind ?? null;
}

/** «2 вопроса», «5 вопросов». */
export function questionsWord(n: number): string {
  return `${n} ${plural(n, ['вопрос', 'вопроса', 'вопросов'])}`;
}

export interface AskButton {
  label: string;
  /** Что за чертой на кнопке: звёзды или слово («бесплатно», «из запаса»). */
  price: number | string;
  /** Подпись под кнопкой. */
  note: string;
}

/** Кнопка под выбранной ступенью: чем платим и что останется. */
export function askButton(o: AskOptionView): AskButton {
  const label = o.premium ? 'Спросить звёзды' : 'Спросить';
  if (o.free) return { label, price: S.ladder.one_tag, note: 'Одна карта в день бесплатно' };
  if (o.credits > 0) {
    const left = o.credits - 1;
    const unit = o.premium ? 'вопрос' : 'расклад';
    return {
      label,
      price: S.ladder.from_stock,
      note: `Спишем один ${unit} · останется ${left}`,
    };
  }
  return { label, price: o.stars, note: S.purchase.note_once.replace(/\.$/, '') };
}
