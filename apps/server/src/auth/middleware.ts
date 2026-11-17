import type { MiddlewareHandler } from 'hono';
import type { Db } from '../db/client';
import { AppError } from '../errors';
import { getUser, upsertUser, type User } from '../modules/users/users';
import type { AppEnv } from '../types';
import { InitDataError, validateInitData, type InitData } from './initData';

export type AuthConfig = {
  botToken?: string;
  /** Только для NODE_ENV=development: работать в браузере без Telegram. */
  devUserId?: number;
};

const unauthorized = (message = 'Нужно открыть приложение из Telegram') =>
  new AppError('unauthorized', message, 401);

/** Достаёт и проверяет initData из `Authorization: tma <initData>`. */
export function readInitData(header: string | undefined, cfg: AuthConfig): InitData {
  if (!cfg.botToken) throw new AppError('unavailable', 'Авторизация пока недоступна', 503);
  if (!header?.startsWith('tma ')) throw unauthorized();
  try {
    return validateInitData(header.slice(4), cfg.botToken);
  } catch (err) {
    if (err instanceof InitDataError)
      throw unauthorized('Сессия не подошла, открой приложение заново');
    throw err;
  }
}

function assertActive(user: User): User {
  if (user.deletedAt) throw unauthorized();
  return user;
}

export function authMiddleware(db: Db, cfg: AuthConfig): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    let user: User | null;
    let startParam: string | null = null;
    if (cfg.devUserId !== undefined) {
      user =
        (await getUser(db, cfg.devUserId)) ??
        (await upsertUser(db, { id: cfg.devUserId, first_name: 'Dev' }, null));
    } else {
      const init = readInitData(c.req.header('authorization'), cfg);
      startParam = init.startParam;
      user =
        (await getUser(db, init.user.id)) ?? (await upsertUser(db, init.user, init.startParam));
    }
    c.set('user', assertActive(user));
    c.set('startParam', startParam);
    c.set('log', c.var.log.child({ userId: user.id }));
    await next();
  };
}

export const requireOnboarded: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.var.user.onboardedAt) {
    throw new AppError('not_onboarded', 'Сначала расскажи немного о себе', 403);
  }
  await next();
};
