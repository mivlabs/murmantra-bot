import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Db } from '../db/client';
import { errorBody } from '../errors';
import type { AppEnv } from '../types';

export function healthRoutes(db: Db) {
  return new Hono<AppEnv>().get('/health', async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ ok: true });
    } catch (err) {
      c.var.log.error({ err }, 'health check: db unavailable');
      return c.json(errorBody('unavailable', 'База недоступна'), 503);
    }
  });
}
