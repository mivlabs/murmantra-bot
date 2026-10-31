import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;

const tgUserSchema = z.object({
  id: z.number().int().positive(),
  first_name: z.string(),
  username: z.string().optional(),
  language_code: z.string().optional(),
});
export type TgUser = z.infer<typeof tgUserSchema>;

export type InitData = {
  user: TgUser;
  startParam: string | null;
  authDate: number;
};

export class InitDataError extends Error {}

/** Проверка подписи Telegram Mini Apps. Бросает InitDataError с причиной (без персданных). */
export function validateInitData(
  raw: string,
  botToken: string,
  now: Date = new Date(),
): InitData {
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) throw new InitDataError('нет подписи');
  params.delete('hash');

  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(checkString).digest();
  const actual = Buffer.from(hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new InitDataError('неверная подпись');
  }

  const authDate = Number(params.get('auth_date'));
  if (!Number.isInteger(authDate) || authDate <= 0) throw new InitDataError('нет auth_date');
  const nowSec = Math.floor(now.getTime() / 1000);
  if (nowSec - authDate > INIT_DATA_MAX_AGE_SEC) throw new InitDataError('initData устарел');
  if (authDate - nowSec > 300) throw new InitDataError('auth_date из будущего');

  let userJson: unknown;
  try {
    userJson = JSON.parse(params.get('user') ?? '');
  } catch {
    throw new InitDataError('нет user');
  }
  const user = tgUserSchema.safeParse(userJson);
  if (!user.success) throw new InitDataError('некорректный user');

  return { user: user.data, startParam: params.get('start_param') || null, authDate };
}
