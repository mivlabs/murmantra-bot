import { Hono } from 'hono';
import { z } from 'zod';
import { authMiddleware, requireOnboarded, type AuthConfig } from '../auth/middleware';
import { AppError, errorBody } from '../errors';
import { shareReading, type ShareDeps } from '../modules/share/share';
import { isValidKey } from '../modules/storage/storage';
import type { AppEnv } from '../types';

export interface ShareRoutesDeps extends Omit<ShareDeps, 'logger'> {
  auth: AuthConfig;
}

const readingId = z.uuid();

/** `POST /api/share/:reading_id` (только своё или пары). Логика в modules/share. */
export function shareApiRoutes(deps: ShareRoutesDeps) {
  const r = new Hono<AppEnv>();
  r.use('/share/*', authMiddleware(deps.db, deps.auth), requireOnboarded);
  r.post('/share/:reading_id', async (c) => {
    const id = readingId.safeParse(c.req.param('reading_id'));
    // Кривой id отвечает так же, как несуществующий и чужой.
    if (!id.success) throw new AppError('not_found', 'Не нашла такой расклад', 404);
    return c.json(await shareReading({ ...deps, logger: c.var.log }, c.var.user, id.data));
  });
  return r;
}

/**
 * `GET /share/:key` публично: картинки для сторис. Ключ неугадываемый, файл неизменяемый,
 * поэтому кэш на год.
 */
export function sharePublicRoutes(storage: ShareDeps['storage']) {
  const r = new Hono<AppEnv>();
  r.get('/share/:key', async (c) => {
    const key = c.req.param('key');
    const data = isValidKey(key) && key.endsWith('.png') ? await storage.get(key) : null;
    if (!data) return c.json(errorBody('not_found', 'Картинки нет'), 404);
    return c.body(Buffer.from(data), 200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  });
  return r;
}
