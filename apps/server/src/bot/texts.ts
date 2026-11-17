import { readFileSync } from 'node:fs';

// В исходниках файл лежит в src/bot/texts/, в сборке копируется в dist/texts/ (см. tsup.config.ts).
export const TERMS_TEXT = readFileSync(
  new URL('./texts/terms.md', import.meta.url),
  'utf-8',
).trim();

const TG_LIMIT = 4000;

/** Режет длинный текст по абзацам, чтобы каждое сообщение влезло в лимит Telegram (4096). */
export function splitMessage(text: string, limit = TG_LIMIT): string[] {
  const chunks: string[] = [];
  let cur = '';
  for (const para of text.split(/\n{2,}/)) {
    const next = cur ? `${cur}\n\n${para}` : para;
    if (next.length <= limit) {
      cur = next;
      continue;
    }
    if (cur) chunks.push(cur);
    cur = para;
    while (cur.length > limit) {
      chunks.push(cur.slice(0, limit));
      cur = cur.slice(limit);
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export const WELCOME = (name: string) =>
  `Привет, ${name}. Это Мурмантра, отрывной календарь.\n\n` +
  'Каждый день один листок: карта дня, луна и примета. На обороте можно спросить о своём: ' +
  'карты и небо считает код, толкование пишется по готовому расчёту.\n\n' +
  'Первый листок уже висит. Тяни, оторвётся.';

export const HELP =
  'Листок дня бесплатный. Вопросы задаются в календаре: одна карта раз в день бесплатно, ' +
  'расклады и вопросы звёздам за звёзды Telegram.\n\n' +
  '/terms: соглашение\n' +
  '/paysupport: оплата и возвраты\n' +
  '/stop: не присылать утренние листки\n' +
  '/deleteme: удалить мои данные\n\n' +
  'Мурмантра это развлекательный сервис. Он не заменяет врача, юриста, психолога и финансового консультанта.';

export const PAYSUPPORT_HELP =
  'Напиши одним сообщением после команды, что случилось с оплатой. Например:\n' +
  '/paysupport списались звёзды, а расклад не пришёл\n\n' +
  'Ответ придёт сюда же.';

export const PAYSUPPORT_SENT =
  'Сообщение получено. Ответ придёт сюда. Если дело в оплате, звёзды вернём.';

// Запас при удалении не обнуляется: учёт покупок (credit_ledger) хранится, оплаченное остаётся
// за аккаунтом Telegram. Поэтому в тексте нет обещания его стереть.
export const DELETEME_CONFIRM =
  'Удалить календарь, историю листков и все расклады? Отменить это нельзя. ' +
  'Купленное в запасе останется за твоим аккаунтом Telegram.';

export const DELETEME_DONE = 'Данные удалены. Календарь можно завести заново в любой день: /start.';

export const DELETEME_CANCELLED = 'Хорошо, всё остаётся на месте.';

export const OPEN_APP = 'Открыть календарь';

export const PAYMENT_DONE = 'Оплачено. Покупка лежит в запасе, возвращайся в календарь.';

export const PAYMENT_REJECTED =
  'С заказом что-то не сошлось, звёзды вернулись на твой счёт. Открой оплату в календаре ещё раз.';
