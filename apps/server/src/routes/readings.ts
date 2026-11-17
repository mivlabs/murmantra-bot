import {
  CreateReadingRequest,
  LeavesQuery,
  QuestionRequest,
  ReadingsQuery,
} from '@ezokot/contracts';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { authMiddleware, requireOnboarded, type AuthConfig } from '../auth/middleware';
import { AppError } from '../errors';
import { getLeaf, listLeaves } from '../modules/leaf/leaf';
import { askQuestion, type QuestionsDeps } from '../modules/questions/questions';
import {
  createReading,
  getOrCreateDaily,
  getOwnReading,
  getOwnReadingView,
  listReadings,
  type ReadingsDeps,
} from '../modules/readings/readings';
import { streamReading, type StreamDeps } from '../modules/readings/stream';
import type { AppEnv } from '../types';
import { parseBody } from './parse';

export interface ReadingRoutesDeps {
  auth: AuthConfig;
  readings: ReadingsDeps;
  questions: Omit<QuestionsDeps, 'logger'>;
  stream: StreamDeps;
}

const readingId = z.uuid();

function parseId(raw: string): string {
  const r = readingId.safeParse(raw);
  // Кривой id отвечает так же, как несуществующий.
  if (!r.success) throw new AppError('not_found', 'Не нашла такой расклад', 404);
  return r.data;
}

/** `/questions`, `/readings*`, `/daily`, `/leaf*`, `/leaves`. Роуты тонкие: логика в modules. */
export function readingRoutes(deps: ReadingRoutesDeps) {
  const r = new Hono<AppEnv>();
  const { db } = deps.readings;
  const auth = authMiddleware(db, deps.auth);
  for (const path of ['/questions', '/readings', '/readings/*', '/daily', '/leaves'])
    r.use(path, auth, requireOnboarded);
  // Листок и его отрывание доступны до анкеты: первый экран новой пользовательницы это календарь.
  for (const path of ['/leaf', '/leaf/*']) r.use(path, auth);

  r.post('/questions', async (c) => {
    const req = await parseBody(c.req.raw, QuestionRequest);
    const res = await askQuestion({ ...deps.questions, logger: c.var.log }, c.var.user, req.text);
    return c.json(res, 201);
  });

  r.post('/readings', async (c) => {
    const req = await parseBody(c.req.raw, CreateReadingRequest);
    const res = await createReading(deps.readings, c.var.user, req);
    return c.json(
      { reading: res.reading, ...(res.duplicate ? { duplicate: true } : {}) },
      res.created ? 201 : 200,
    );
  });

  r.get('/readings', async (c) => {
    const q = ReadingsQuery.safeParse(c.req.query());
    if (!q.success) {
      throw new AppError('validation_error', q.error.issues[0]?.message ?? 'Неверный запрос', 400);
    }
    return c.json(await listReadings(db, c.var.user.id, q.data));
  });

  r.get('/readings/:id', async (c) => {
    return c.json({
      reading: await getOwnReadingView(db, c.var.user.id, parseId(c.req.param('id'))),
    });
  });

  r.get('/readings/:id/stream', async (c) => {
    const row = await getOwnReading(db, c.var.user.id, parseId(c.req.param('id')));
    return streamSSE(c, async (stream) => {
      await streamReading(
        deps.stream,
        row,
        async (ev) => {
          if (ev.event === 'ping') await stream.write(': ping\n\n');
          else await stream.writeSSE({ event: ev.event, data: JSON.stringify(ev.data) });
        },
        (fn) => stream.onAbort(fn),
      );
    });
  });

  r.get('/daily', async (c) => {
    const res = await getOrCreateDaily(deps.readings, c.var.user);
    return c.json({ local_date: res.localDate, reading: res.reading });
  });

  // Листок дня: сегодняшний и вчерашний (его отрывают утром).
  r.get('/leaf', async (c) => {
    return c.json(await getLeaf(db, c.var.user, deps.readings.now?.() ?? new Date()));
  });

  // Оторвать листок: открыть карту дня (идемпотентно, одна на локальные сутки, без LLM).
  r.post('/leaf/tear', async (c) => {
    await getOrCreateDaily(deps.readings, c.var.user);
    return c.json(await getLeaf(db, c.var.user, deps.readings.now?.() ?? new Date()));
  });

  // Оторванные листки: история по дням.
  r.get('/leaves', async (c) => {
    const q = LeavesQuery.safeParse(c.req.query());
    if (!q.success) {
      throw new AppError('validation_error', q.error.issues[0]?.message ?? 'Неверный запрос', 400);
    }
    return c.json(await listLeaves(db, c.var.user, q.data, deps.readings.now?.() ?? new Date()));
  });

  return r;
}
