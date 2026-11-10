import { CLIENT_EVENT_NAMES } from '@ezokot/contracts';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SERVER_EVENT_NAMES } from './events';

/**
 * Критерий приёмки куска 22: каждое событие из docs/business-processes.md 4 где-то пишется.
 * Статическая проверка исходников (без тестов): серверные через `track(…, 'name'` или
 * `serverEventRow(…, 'name'`, клиентские через `track('name'` в apps/web/src.
 */

const root = fileURLToPath(new URL('../../../../../', import.meta.url));

function sources(dir: string): string {
  let out = '';
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'node_modules' && name !== '__snapshots__') out += sources(p);
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out += readFileSync(p, 'utf8') + '\n';
    }
  }
  return out;
}

/** Список из business-processes.md 4 (документ — источник правды). */
const DOC_EVENTS = [
  'app_opened',
  'onboarding_started',
  'onboarding_completed',
  'free_result_viewed',
  'paywall_shown',
  'invoice_opened',
  'payment_succeeded',
  'payment_refunded',
  'admin_grant',
  'paywall_cancelled',
  'reading_created',
  'reading_failed',
  'share_story',
  'share_message',
  'compat_invite_created',
  'compat_invite_opened',
  'referral_rewarded',
  'push_sent',
  'push_opened',
  'safety_refusal',
  'safety_crisis',
  'llm_fallback',
];

describe('белый список событий', () => {
  const server = sources(join(root, 'apps/server/src'));
  const web = sources(join(root, 'apps/web/src'));

  it('покрывает все события из business-processes.md 4, серверные и клиентские не пересекаются', () => {
    const all = [...SERVER_EVENT_NAMES, ...CLIENT_EVENT_NAMES];
    for (const name of DOC_EVENTS) expect(all).toContain(name);
    expect(new Set(all).size).toBe(all.length);
  });

  it.each(SERVER_EVENT_NAMES)('серверное %s пишется в коде сервера', (name) => {
    const re = new RegExp(`(track|serverEventRow)\\([^;]*?'${name}'`, 's');
    expect(re.test(server)).toBe(true);
  });

  it.each(CLIENT_EVENT_NAMES)('клиентское %s пишется во фронте', (name) => {
    const re = new RegExp(`track\\(\\s*'${name}'`);
    expect(re.test(web)).toBe(true);
  });
});
