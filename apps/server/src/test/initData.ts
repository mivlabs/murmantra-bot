import { createHmac } from 'node:crypto';

export const TEST_BOT_TOKEN = '123456:TEST-TOKEN';

/** Подписанный initData Telegram для тестов роутов (как его шлёт Mini App). */
export function signInitData(
  over: { id?: number; first_name?: string; start_param?: string; auth_date?: number } = {},
  token = TEST_BOT_TOKEN,
): string {
  const fields: Record<string, string> = {
    auth_date: String(over.auth_date ?? Math.floor(Date.now() / 1000)),
    user: JSON.stringify({
      id: over.id ?? 100,
      first_name: over.first_name ?? 'Маша',
      username: 'm',
    }),
  };
  if (over.start_param) fields.start_param = over.start_param;
  const check = Object.entries(fields)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}
