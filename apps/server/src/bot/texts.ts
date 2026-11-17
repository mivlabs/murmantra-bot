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
  'Что я умею:\n\n' +
  '• Открой календарь кнопкой ниже: там листок дня, расклады, вопросы звёздам и матрица судьбы.\n' +
  '/terms — соглашение и дисклеймер\n' +
  '/paysupport — вопрос по оплате или возврату\n' +
  '/stop — не присылать утренние листки\n' +
  '/deleteme — удалить мои данные\n\n' +
  'Важно: это развлекательный сервис, не консультация врача, юриста или финансиста.';

export const PAYSUPPORT_HELP =
  'Напиши, что случилось, одним сообщением после команды. Например:\n' +
  '/paysupport списались звёзды, а расклад не пришёл\n\n' +
  'Я передам это команде, и мы разберёмся с оплатой или вернём звёзды.';

export const PAYSUPPORT_SENT =
  'Передала команде, скоро ответим. Если дело в оплате, звёзды вернём.';

export const DELETEME_CONFIRM =
  'Удалить твои данные? Я сотру дату рождения, вопросы, расклады и всё, что с тобой связано. ' +
  'Запас раскладов тоже обнулится. Это нельзя отменить.';

export const DELETEME_DONE =
  'Готово, данные удалены. Если захочешь вернуться, просто нажми /start.';

export const DELETEME_CANCELLED = 'Ок, ничего не удаляю.';

export const OPEN_APP = 'Открыть календарь';

export const PAYMENT_DONE = 'Оплачено. Покупка лежит в запасе, возвращайся в календарь.';

export const PAYMENT_REJECTED =
  'Что-то не сошлось с заказом, поэтому звёзды я вернула. Открой оплату в приложении ещё раз.';
