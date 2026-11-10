import type { Reading } from '@ezokot/contracts';

/** Запись старше этого уже открывали раньше: переворот не повторяем, мс. С запасом на разницу часов. */
export const DAILY_FRESH_MS = 60_000;

/**
 * Показать карту дня сразу лицом вверх, без анимации. Решаем по самой записи, а не по тому, как
 * открыли экран: `GET /daily` по тапу «Вытянуть» может вернуть карту, открытую раньше (другое
 * устройство, вкладка), а свежая карта приходит ещё не готовой.
 */
export function dailyInstant(r: Pick<Reading, 'status' | 'created_at'>, now: number): boolean {
  if (r.status === 'done') return true;
  const created = Date.parse(r.created_at);
  return Number.isFinite(created) && now - created >= DAILY_FRESH_MS;
}
