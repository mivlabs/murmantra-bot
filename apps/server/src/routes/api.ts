import {
  CitiesQuery,
  NEAREST_CITY_MAX_KM,
  NatalRequest,
  NearestCityRequest,
  OnboardingRequest,
  PatchMeRequest,
} from '@ezokot/contracts';
import { Hono } from 'hono';
import { authMiddleware, readInitData, type AuthConfig } from '../auth/middleware';
import type { Db } from '../db/client';
import { AppError } from '../errors';
import { startParamProp, track } from '../modules/analytics/events';
import { nearestCity, searchCities } from '../modules/cities/cities';
import { acceptCompatStart } from '../modules/compat/compat';
import type { UserMessenger } from '../modules/notify/messenger';
import { natalChart } from '../modules/natal/natal';
import { markVisit } from '../modules/push/push';
import { pendingGiftFrom } from '../modules/referrals/referrals';
import { getMeFull } from '../modules/users/me';
import { onboard } from '../modules/users/onboarding';
import { patchUser, toMe, upsertUser } from '../modules/users/users';
import type { AppEnv } from '../types';
import { parseBody } from './parse';

export type ApiDeps = {
  db: Db;
  auth: AuthConfig;
  /** Запуск генерации тизера пары после входа по ссылке совместимости. */
  runner: { start(readingId: string): void };
  messenger?: UserMessenger;
  now?: () => Date;
};

export function apiRoutes({ db, auth, runner, messenger, now }: ApiDeps) {
  const flow = { db, runner, ...(messenger ? { messenger } : {}), ...(now ? { now } : {}) };
  const api = new Hono<AppEnv>();

  // Проверка initData + upsert; сюда клиент приходит первым.
  api.post('/auth', async (c) => {
    if (auth.devUserId !== undefined) {
      const user = await upsertUser(db, { id: auth.devUserId, first_name: 'Dev' }, null);
      await track(db, user.id, 'app_opened');
      await markVisit(db, user);
      return c.json(toMe(user));
    }
    const init = readInitData(c.req.header('authorization'), auth);
    const user = await upsertUser(db, init.user, init.startParam);
    if (user.deletedAt)
      throw new AppError('unauthorized', 'Нужно открыть приложение из Telegram', 401);
    // Каждый запуск Mini App (D1/D7 и источники). start_param этого запуска, не первого входа.
    await track(db, user.id, 'app_opened', startParamProp(init.startParam));
    // Заход возвращает ежедневные листки, если она была в тихом режиме.
    await markVisit(db, user);
    // Ссылка совместимости из этого запуска: закрепить за ней invite (и сразу пара, если дата есть).
    const start = await acceptCompatStart(flow, user, init.startParam);
    // До онбординга: чей подарок её ждёт (строка под первым листком).
    const giftFrom = user.onboardedAt ? null : await pendingGiftFrom(db, user.id);
    return c.json({
      ...toMe(user),
      ...(start ? { start } : {}),
      ...(giftFrom ? { gift_from: giftFrom } : {}),
    });
  });

  api.use('/me', authMiddleware(db, auth));
  api.use('/me/*', authMiddleware(db, auth));

  // Профиль с балансами и бесплатными лимитами на сегодня.
  api.get('/me', async (c) => c.json(await getMeFull(db, c.var.user)));

  api.post('/me/onboarding', async (c) => {
    const req = await parseBody(c.req.raw, OnboardingRequest);
    return c.json(await onboard(flow, c.var.user, req, c.var.startParam));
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

  // «Определить город»: точка из Telegram LocationManager → ближайший город. Координаты в теле
  // POST (не в URL), не храним и не логируем (логгер запросов пишет только path).
  api.use('/cities/nearest', authMiddleware(db, auth));
  api.post('/cities/nearest', async (c) => {
    const body: unknown = await c.req.json().catch(() => undefined);
    const q = NearestCityRequest.safeParse(body);
    if (!q.success) {
      throw new AppError('validation_error', 'Нужны координаты lat и lon', 400);
    }
    return c.json({ city: await nearestCity(db, q.data.lat, q.data.lon, NEAREST_CITY_MAX_KM) });
  });

  // Бесплатный калькулятор натала: только расчёт, ничего не сохраняем. Дата и город в теле POST.
  api.use('/natal', authMiddleware(db, auth));
  api.post('/natal', async (c) => {
    const req = await parseBody(c.req.raw, NatalRequest);
    return c.json(await natalChart(db, req, now?.()));
  });

  return api;
}
