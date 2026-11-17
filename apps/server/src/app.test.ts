import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { createDb } from './db/client';
import { AppError, onError } from './errors';
import { setupTestDb } from './test/db';
import type { AppEnv } from './types';

const logger = pino({ level: 'silent' });
const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

describe('GET /health', () => {
  it('200 {ok:true} при живой БД', async () => {
    const res = await createApp({ db: t.db, logger }).request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('503 при недоступной БД', async () => {
    const dead = createDb('postgres://ezokot:ezokot@127.0.0.1:1/none');
    const res = await createApp({ db: dead.db, logger }).request('/health');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: { code: 'unavailable', message: expect.any(String) },
    });
    await dead.close();
  });

  it('отдаёт x-request-id и уважает входящий', async () => {
    const app = createApp({ db: t.db, logger });
    const generated = await app.request('/health');
    expect(generated.headers.get('x-request-id')).toBeTruthy();
    const echoed = await app.request('/health', { headers: { 'x-request-id': 'abc' } });
    expect(echoed.headers.get('x-request-id')).toBe('abc');
  });
});

describe('ошибки', () => {
  it('404 для неизвестного пути в формате {error:{code,message}}', async () => {
    const res = await createApp({ db: t.db, logger }).request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: expect.any(String) } });
  });

  it('AppError превращается в свой статус, прочее в 500 internal без утечки деталей', async () => {
    const app = new Hono<AppEnv>();
    app.use('*', async (c, next) => {
      c.set('log', logger);
      await next();
    });
    app.onError(onError);
    app.get('/app', () => {
      throw new AppError('limit_reached', 'лимит', 429);
    });
    app.get('/boom', () => {
      throw new Error('секрет внутри');
    });

    const known = await app.request('/app');
    expect(known.status).toBe(429);
    expect(await known.json()).toEqual({ error: { code: 'limit_reached', message: 'лимит' } });

    const unknown = await app.request('/boom');
    expect(unknown.status).toBe(500);
    const body = (await unknown.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('internal');
    expect(body.error.message).not.toContain('секрет');
  });
});

describe('статика', () => {
  const dist = mkdtempSync(join(tmpdir(), 'ezokot-web-'));
  writeFileSync(join(dist, 'index.html'), '<html>spa</html>');
  writeFileSync(join(dist, 'app.js'), 'console.log(1)');

  it('отдаёт файлы и SPA-фоллбэк на index.html', async () => {
    const app = createApp({ db: t.db, logger, webDist: dist });
    expect(await (await app.request('/app.js')).text()).toContain('console.log');
    expect(await (await app.request('/some/route')).text()).toContain('spa');
  });

  it('не перехватывает /api и /health', async () => {
    const app = createApp({ db: t.db, logger, webDist: dist });
    const api = await app.request('/api/nope');
    expect(api.status).toBe(404);
    expect(await api.json()).toMatchObject({ error: { code: 'not_found' } });
    expect((await app.request('/health')).status).toBe(200);
  });

  it('без папки dist статика не подключается', async () => {
    const app = createApp({ db: t.db, logger, webDist: join(dist, 'missing') });
    expect((await app.request('/some/route')).status).toBe(404);
  });
});
