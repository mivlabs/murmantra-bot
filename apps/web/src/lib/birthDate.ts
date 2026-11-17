import { BIRTH_DATE_MIN } from '@ezokot/contracts';

/** Части даты из трёх полей ввода, как их набрала пользовательница. */
export interface DateParts {
  day: string;
  month: string;
  year: string;
}

export type BirthDateCheck = { ok: true; iso: string } | { ok: false; error: string };

const pad = (n: number) => String(n).padStart(2, '0');

/** Самая поздняя дата рождения: 10 лет назад (как `maxBirthDate` на сервере). */
export function maxBirthDate(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

/**
 * Проверка даты до отправки: те же правила и тексты, что у сервера (`validateBirthDate`), чтобы
 * ошибка показывалась сразу. Сервер всё равно проверяет сам.
 */
export function checkBirthDate(p: DateParts, now: Date = new Date()): BirthDateCheck {
  const d = Number(p.day);
  const m = Number(p.month);
  const y = Number(p.year);
  if (!p.day || !p.month || p.year.length !== 4 || !d || !m || !y) {
    return { ok: false, error: 'Введи дату полностью: день, месяц и год' };
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return { ok: false, error: 'Такой даты не существует, проверь число и месяц' };
  }
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  if (iso < BIRTH_DATE_MIN) return { ok: false, error: 'Дата рождения не раньше 1930 года' };
  if (iso > maxBirthDate(now)) {
    return { ok: false, error: 'Дата рождения выглядит неправдоподобно, проверь год' };
  }
  return { ok: true, iso };
}

/** Оставляет только цифры и режет до `max` знаков (вставка «14.03.2001» в поле дня тоже ок). */
export function digitsOnly(value: string, max: number): string {
  return value.replace(/\D/g, '').slice(0, max);
}

/** `2001-03-14` → части для полей. */
export function isoToParts(iso: string | null | undefined): DateParts {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return m
    ? { year: m[1] ?? '', month: m[2] ?? '', day: m[3] ?? '' }
    : { day: '', month: '', year: '' };
}

/**
 * Вставка целой даты в любое поле: «14.03.2001», «14 03 2001», «2001-03-14». Не похоже на дату → null.
 */
export function parsePastedDate(text: string): DateParts | null {
  const t = text.trim();
  let m = /^(\d{1,2})[.\s/-](\d{1,2})[.\s/-](\d{4})$/.exec(t);
  if (m) return { day: pad(Number(m[1])), month: pad(Number(m[2])), year: m[3] ?? '' };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return { day: pad(Number(m[3])), month: pad(Number(m[2])), year: m[1] ?? '' };
  return null;
}
