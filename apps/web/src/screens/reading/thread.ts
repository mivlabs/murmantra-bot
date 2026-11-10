import type { Reading } from '@ezokot/contracts';
import { FREE_LIMITS } from '@ezokot/core/browser';

/** Сколько уточнений можно задать к одному раскладу (сервер держит тот же лимит). */
export const FOLLOWUPS_PER_PARENT = FREE_LIMITS.followupsPerParent;

/** Уточнения к раскладу по порядку: старые сверху. Повторы id (кэш + новые) схлопываем. */
export function followupsOf(items: readonly Reading[], parentId: string): Reading[] {
  const seen = new Map<string, Reading>();
  for (const r of items) {
    if (r.kind === 'followup' && r.parent_id === parentId) seen.set(r.id, r);
  }
  return [...seen.values()].sort((a, b) =>
    a.created_at === b.created_at ? a.id.localeCompare(b.id) : a.created_at < b.created_at ? -1 : 1,
  );
}

/** Сколько уточнений осталось: упавшие не считаются (кредит за них вернулся). */
export function followupsLeft(list: readonly Reading[]): number {
  const used = list.filter((r) => r.status !== 'failed').length;
  return Math.max(0, FOLLOWUPS_PER_PARENT - used);
}
