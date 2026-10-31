import { OnboardingRequest, PatchMeRequest } from '@ezokot/contracts';
import { Hono } from 'hono';
import type { z } from 'zod';
import { authMiddleware, readInitData, type AuthConfig } from '../auth/middleware';
import type { Db } from '../db/client';
import { AppError } from '../errors';
import {
  completeOnboarding,
  patchUser,
  toMe,
  upsertUser,
} from '../modules/users/users';
import type { AppEnv } from '../types';

export type ApiDeps = { db: Db; auth: AuthConfig };

async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const body: unknown = await req.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('validation_error', parsed.error.issues[0]?.message ?? 'Неверные данные', 400);
  }
  return parsed.data;
}

export function apiRoutes({ db, auth }: ApiDeps) {
  const api = new Hono<AppEnv>();

  // Проверка initData + upsert; сюда клиент приходит первым.
  api.post('/auth', async (c) => {
    if (auth.devUserId !== undefined) {
      const user = await upsertUser(db, { id: auth.devUserId, first_name: 'Dev' }, null);
      return c.json(toMe(user));
    }
    const init = readInitData(c.req.header('authorization'), auth);
    const user = await upsertUser(db, init.user, init.startParam);
    if (user.deletedAt) throw new AppError('unauthorized', 'Нужно открыть приложение из Telegram', 401);
    return c.json(toMe(user));
  });

  api.use('/me', authMiddleware(db, auth));
  api.use('/me/*', authMiddleware(db, auth));

  api.get('/me', (c) => c.json(toMe(c.var.user)));

  api.post('/me/onboarding', async (c) => {
    const req = await parseBody(c.req.raw, OnboardingRequest);
    const user = await completeOnboarding(db, c.var.user.id, req);
    return c.json(toMe(user));
  });

  api.patch('/me', async (c) => {
    const req = await parseBody(c.req.raw, PatchMeRequest);
    const user = await patchUser(db, c.var.user.id, req);
    return c.json(toMe(user));
  });

  return api;
}
