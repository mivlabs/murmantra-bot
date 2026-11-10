/**
 * Нормализация для поиска городов: нижний регистр, ё → е, дефисы и тире → пробел,
 * схлопнутые пробелы. Одна функция и для строки поиска в БД (`cities.search`), и для запроса.
 */
export function normalizeCityText(s: string): string {
  return s
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[-‐-―_.,()'"«»]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Строка поиска города: основное название первым (по нему сортировка «начинается с»), затем
 * алиасы без повторов, через « | ».
 */
export function citySearchString(nameRu: string, aliases: readonly string[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of [nameRu, ...aliases]) {
    const n = normalizeCityText(raw);
    if (n && !seen.has(n)) {
      seen.add(n);
      parts.push(n);
    }
  }
  return parts.join(' | ');
}

/** Экранирование для `LIKE ... ESCAPE '\'`. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
