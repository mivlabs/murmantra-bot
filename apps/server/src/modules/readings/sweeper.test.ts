import { seededRng } from '@ezokot/core';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCK_KEYS, runLocked } from '../../cron';
import { sweeperJob } from '../../cron/jobs';
import { creditLedger, readings } from '../../db/schema';
import { setupTestDb } from '../../test/db';
import { GatedLlm } from '../../test/llm';
import { consume, getBalance, grant, refundForFailed } from '../credits/credits';
import { upsertUser } from '../users/users';
import { ReadingBus } from './bus';
import { drawTarot } from './compute';
import { createRunner } from './runner';
import { afterSweep, sweepStuck } from './sweeper';

const t = await setupTestDb();
beforeEach(async () => {
  await t.reset();
  await upsertUser(t.db, { id: 1, first_name: 'A' }, null);
});
afterAll(t.close);

async function paidReading(status: string, ageMs: number) {
  return t.db.transaction(async (tx) => {
    const [r] = await tx
      .insert(readings)
      .values({
        userId: 1,
        kind: 'tarot3',
        source: 'credit',
        status,
        input: {},
        createdAt: new Date(Date.now() - ageMs),
      })
      .returning({ id: readings.id });
    await consume(tx, 1, 'tarot3', r!.id);
    return r!.id;
  });
}

describe('credits', () => {
  it('consume при нуле: 402 payment_required, ничего не пишет', async () => {
    await expect(
      t.db.transaction(async (tx) => {
        const [r] = await tx
          .insert(readings)
          .values({ userId: 1, kind: 'tarot3', source: 'credit', status: 'pending', input: {} })
          .returning({ id: readings.id });
        await consume(tx, 1, 'tarot3', r!.id);
      }),
    ).rejects.toMatchObject({ code: 'payment_required', status: 402 });
    expect(await t.db.select().from(creditLedger)).toHaveLength(0);
    expect(await t.db.select().from(readings)).toHaveLength(0);
  });

  it('refundForFailed идемпотентен', async () => {
    await grant(t.db, { userId: 1, creditKind: 'tarot3', amount: 1, reason: 'admin' });
    const id = await paidReading('generating', 0);
    expect(await getBalance(t.db, 1, 'tarot3')).toBe(0);
    expect(await t.db.transaction((tx) => refundForFailed(tx, id))).toBe(1);
    expect(await t.db.transaction((tx) => refundForFailed(tx, id))).toBe(0);
    expect(await getBalance(t.db, 1, 'tarot3')).toBe(1);
  });

  it('grant принимает только положительное целое', async () => {
    await expect(
      grant(t.db, { userId: 1, creditKind: 'tarot3', amount: 0, reason: 'admin' }),
    ).rejects.toThrow(RangeError);
  });
});

describe('sweepStuck', () => {
  it('зависшие > 3 мин → failed + возврат; свежие и готовые не трогает', async () => {
    await grant(t.db, { userId: 1, creditKind: 'tarot3', amount: 3, reason: 'admin' });
    const stuck = await paidReading('generating', 4 * 60_000);
    const fresh = await paidReading('pending', 30_000);
    const done = await paidReading('done', 10 * 60_000);
    const swept = await sweepStuck(t.db);
    expect(swept.map((s) => s.id)).toEqual([stuck]);
    expect(swept[0]?.refunded).toBe(1);
    const status = async (id: string) =>
      (await t.db.select({ s: readings.status }).from(readings).where(eq(readings.id, id)))[0]?.s;
    expect(await status(stuck)).toBe('failed');
    expect(await status(fresh)).toBe('pending');
    expect(await status(done)).toBe('done');
    expect(await getBalance(t.db, 1, 'tarot3')).toBe(1);
    // повторный проход ничего не делает
    expect(await sweepStuck(t.db)).toEqual([]);
  });

  it('cron-задача: под advisory lock, будит SSE и пишет админам', async () => {
    await grant(t.db, { userId: 1, creditKind: 'tarot3', amount: 1, reason: 'admin' });
    const stuck = await paidReading('pending', 5 * 60_000);
    const bus = new ReadingBus();
    const seen: string[] = [];
    bus.subscribe(stuck, (ev) => seen.push(ev.type));
    const notify = vi.fn(async () => 1);
    await sweeperJob({ db: t.db, bus, notify }).run();
    expect(seen).toEqual(['error']);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(await getBalance(t.db, 1, 'tarot3')).toBe(1);
  });

  it('runLocked: второй держатель того же ключа не выполняет задачу', async () => {
    let inner: Awaited<ReturnType<typeof runLocked<string>>> | undefined;
    const outer = await runLocked(t.db, LOCK_KEYS.sweeper, async () => {
      inner = await runLocked(t.db, LOCK_KEYS.sweeper, async () => 'second');
      return 'first';
    });
    expect(outer).toEqual({ ran: true, result: 'first' });
    expect(inner).toEqual({ ran: false });
  });
});

describe('runner после sweeper', () => {
  it('reading закрыт sweeper посреди генерации: канал в шине не остаётся', async () => {
    await grant(t.db, { userId: 1, creditKind: 'tarot3', amount: 1, reason: 'admin' });
    const [r] = await t.db
      .insert(readings)
      .values({
        userId: 1,
        kind: 'tarot3',
        source: 'credit',
        status: 'pending',
        input: drawTarot('tarot3', seededRng(1), 'majors'),
      })
      .returning({ id: readings.id });
    await t.db.transaction((tx) => consume(tx, 1, 'tarot3', r!.id));
    const id = r!.id;

    const bus = new ReadingBus();
    const llm = new GatedLlm('# Тест\nПервый ', 'абзац.\n## Совет\nДа.');
    const notify = vi.fn(async () => 1);
    const runner = createRunner({
      db: t.db,
      llm,
      bus,
      logger: pino({ level: 'silent' }),
      freeCapUsd: 2,
      notify,
    });
    runner.start(id);
    for (let i = 0; i < 200 && bus.size() === 0; i++)
      await new Promise((res) => setTimeout(res, 20));
    expect(bus.size()).toBe(1);

    const swept = await sweepStuck(t.db, { olderThanMs: 0, now: new Date(Date.now() + 1000) });
    expect(swept.map((s) => s.id)).toEqual([id]);
    expect(swept[0]?.source).toBe('credit');
    await afterSweep(swept, { bus, notify });
    expect(bus.size()).toBe(0);

    llm.release();
    await runner.idle();
    expect(bus.size()).toBe(0);
    const [row] = await t.db.select().from(readings).where(eq(readings.id, id));
    expect(row?.status).toBe('failed');
    expect(await getBalance(t.db, 1, 'tarot3')).toBe(1);
  });
});
