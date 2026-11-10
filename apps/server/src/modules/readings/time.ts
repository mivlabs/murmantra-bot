/** Локальная дата `YYYY-MM-DD` в таймзоне пользователя («сутки» из business-processes.md раздел 1). */
export function localDate(tz: string, now: Date = new Date()): string {
  try {
    return formatIn(tz, now);
  } catch {
    // tz в БД проверяется при записи, но на всякий случай не падаем: сутки по Москве
    return formatIn('Europe/Moscow', now);
  }
}

function formatIn(timeZone: string, now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
