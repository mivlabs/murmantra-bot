import { CitiesQuery, OnboardingRequest, PatchMeRequest } from '@ezokot/contracts';
import { Hono } from 'hono';
import { authMiddleware, readInitData, type AuthConfig } from '../auth/middleware';
import type { Db } from '../db/client';
import { AppError } from '../errors';
import { searchCities } from '../modules/cities/cities';
import { getMeFull } from '../modules/users/me';
import {
  completeOnboarding,
  patchUser,
  toMe,
  upsertUser,
} from '../modules/users/users';
import type { AppEnv } from '../types';
import { parseBody } from './parse';

export type ApiDeps = { db: Db; auth: AuthConfig };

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

  // Профиль с балансами и бесплатными лимитами на сегодня.
  api.get('/me', async (c) => c.json(await getMeFull(db, c.var.user)));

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

  // Поиск города для хорара (справочник GeoNames в БД), топ-10.
  api.use('/cities', authMiddleware(db, auth));
  api.get('/cities', async (c) => {
    const q = CitiesQuery.safeParse(c.req.query());
    if (!q.success) {
      throw new AppError('validation_error', q.error.issues[0]?.message ?? 'Неверный запрос', 400);
    }
    return c.json({ items: await searchCities(db, q.data.q) });
  });

  return api;
}
