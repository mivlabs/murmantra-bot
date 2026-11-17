import { MONTHS_GENITIVE_RU, SIGN_IN_RU, type Almanac } from '@ezokot/core';
import content from './push.ru.json';

/**
 * Тексты утренних пушей (реконцепт «Личный альманах»). Шаблоны лежат в `push.ru.json` (контент
 * реконцепта), здесь только подстановка: без LLM, без имён, без текста вопросов, без эмодзи и
 * восклицательных знаков. Утренний листок называет дату, день недели и фазу Луны, карту не
 * раскрывает. Номер шаблона пишется в `push_sent`: у воскресенья и событий номера свои.
 */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «17 ноября». */
export const dayRu = (a: Pick<Almanac, 'day' | 'month'>) =>
  `${a.day} ${MONTHS_GENITIVE_RU[a.month - 1]}`;

/** Переменные шаблонов (`push.ru.json` → `_vars`). */
export function pushVars(a: Almanac): Record<string, string> {
  return {
    weekday: cap(a.weekday_ru),
    weekday_lc: a.weekday_ru,
    date: dayRu(a),
    moon: a.moon.label_ru,
    moon_lc: a.moon.label_ru.toLowerCase(),
    countdown: cap(a.moon.next.text_ru),
    day_of_year: String(a.day_of_year),
    days_in_year: String(a.days_in_year),
    sign_in: a.event ? SIGN_IN_RU[a.event.sign] : '',
  };
}

/** Подставляет `{переменные}`. Неизвестная переменная это ошибка шаблона, а не пустое место. */
export function fill(template: string, vars: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = vars[key];
    if (v === undefined) throw new Error(`push template: нет переменной ${key}`);
    return v;
  });
}

export const PUSH_TEMPLATES: readonly string[] = content.morning;
/** Воскресенье без расклада на неделю (он появится в P1): шаблоны без счётчика листков. */
const SUNDAY_TEMPLATES = content.sunday_not_earned.filter((t) => !t.includes('{n}'));

/** Номера особых шаблонов в `push_sent.template`. */
export const PUSH_TEMPLATE_SUNDAY = 100;
export const PUSH_TEMPLATE_NEW_MOON = 200;
export const PUSH_TEMPLATE_FULL_MOON = 201;

export interface PushMessage {
  template: number;
  text: string;
}

const dayNumber = (localDate: string) =>
  Math.floor(Date.parse(`${localDate}T00:00:00Z`) / 86_400_000);
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Детерминированный обычный шаблон по дню и id: два дня подряд у одной получательницы разные. */
export function pickTemplate(userId: number, localDate: string): number {
  return mod(dayNumber(localDate) + userId, PUSH_TEMPLATES.length);
}

/**
 * Сообщение на дату. Событие неба заменяет обычный листок, у воскресенья свои шаблоны; в
 * остальные дни шаблон по дню и id.
 */
export function pushMessage(userId: number, almanac: Almanac): PushMessage {
  const vars = pushVars(almanac);
  if (almanac.event) {
    const text =
      almanac.event.kind === 'new_moon'
        ? 'Сегодня новолуние {sign_in}. {weekday}, {date}. Листок сегодня красный.'
        : 'Сегодня полнолуние {sign_in}. {weekday}, {date}. Листок сегодня красный.';
    return {
      template:
        almanac.event.kind === 'new_moon' ? PUSH_TEMPLATE_NEW_MOON : PUSH_TEMPLATE_FULL_MOON,
      text: fill(text, vars),
    };
  }
  if (almanac.weekday === 0) {
    const i = mod(Math.floor(dayNumber(almanac.date) / 7) + userId, SUNDAY_TEMPLATES.length);
    return { template: PUSH_TEMPLATE_SUNDAY + i, text: fill(SUNDAY_TEMPLATES[i]!, vars) };
  }
  const template = pickTemplate(userId, almanac.date);
  return { template, text: fill(PUSH_TEMPLATES[template]!, vars) };
}

export const PUSH_BUTTON = content.button.tear;

/** Админам: за один прогон набралось слишком много получательниц. */
export const PUSH_BIG_RUN_WARNING = (count: number) =>
  `Пуши: за один прогон выбрано ${count} пользователей (порог ${PUSH_BIG_RUN_THRESHOLD}). ` +
  'Отправка идёт пачками со скоростью до 25 сообщений в секунду, займёт около ' +
  `${Math.ceil(count / 25 / 60)} мин.`;

export const PUSH_BIG_RUN_THRESHOLD = 5000;

/** Ответ на `/stop`. */
export const PUSH_STOPPED =
  'Утренние листки больше не присылаю. Календарь откроется в любой день, вернуть сообщения можно в настройках.';
