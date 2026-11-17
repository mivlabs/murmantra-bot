import { EventsRequest, type EventsResponse } from '@ezokot/contracts';
import { Hono } from 'hono';
import { authMiddleware, type AuthConfig } from '../auth/middleware';
import type { Db } from '../db/client';
import { trackClientEvents } from '../modules/analytics/events';
import type { RateLimiter } from '../modules/share/limits';
import type { AppEnv } from '../types';
import { parseBody } from './parse';

export interface EventRoutesDeps {
  db: Db;
  auth: AuthConfig;
  /** 60 событий в минуту на пользовательницу (EVENTS_RATE). */
  rateLimit: RateLimiter;
}

/**
 * `POST /events {events: [...]}`: батч до 20 клиентских событий. Онбординг не нужен
 * (`onboarding_started` приходит до него). Лимит считается по событиям, а не по запросам.
 */
export function eventRoutes(deps: EventRoutesDeps) {
  const r = new Hono<AppEnv>();
  r.use('/events', authMiddleware(deps.db, deps.auth));
  r.post('/events', async (c) => {
    const req = await parseBody(c.req.raw, EventsRequest);
    deps.rateLimit.take(c.var.user.id, req.events.length);
    const res: EventsResponse = await trackClientEvents(deps.db, c.var.user.id, req.events);
    return c.json(res);
  });
  return r;
}
