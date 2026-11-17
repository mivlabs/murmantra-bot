import strings from '../content/strings.ru.json';

/**
 * Тексты интерфейса: единый вычитанный источник `content/strings.ru.json` (голос календаря:
 * на «ты», коротко, без восклицательных знаков, без обращений в женском или мужском роде).
 */
export const S = strings;

/** Подставляет `{name}` в шаблон. Незнакомая переменная остаётся как есть. */
export function fill(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : m,
  );
}

/** Русское склонение по числу: plural(3, ['листок', 'листка', 'листков']) → «листка». */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}
