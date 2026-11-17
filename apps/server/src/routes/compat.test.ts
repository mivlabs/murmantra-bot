import { seededRng } from '@ezokot/core';
import { and, eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import {
  compatInvites,
  compatPairs,
  creditLedger,
  events,
  readings,
  referrals,
  users,
} from '../db/schema';
import { deleteAccount } from '../modules/account/account';
import { spentToday } from '../llm/spend';
import { getBalance, grant } from '../modules/credits/credits';
import type { UserMessenger } from '../modules/notify/messenger';
import { completeOnboarding, upsertUser } from '../modules/users/users';
import { createServices } from '../services';
import { setupTestDb } from '../test/db';
import { signInitData, TEST_BOT_TOKEN } from '../test/initData';
import { READING_TEXT, SwitchableLlm } from '../test/llm';

const logger = pino({ level: 'silent' });
vi.setConfig({ testTimeout: 180_000 });
const t = await setupTestDb();
afterAll(t.close);

const A = 100; // автор приглашения
const B = 200; // приглашённая
const C = 300; // посторонняя
const BIRTH_A = '1990-05-17';
const BIRTH_B = '1994-11-03';

let services: ReturnType<typeof createServices>;
let app: ReturnType<typeof createApp>;
let sent: { userId: number; text: string; startParam?: string }[];
let llm: SwitchableLlm;

beforeEach(async () => {
  await t.reset();
  sent = [];
  const messenger: UserMessenger = {
    async send(userId, text, button) {
      sent.push({ userId, text, ...(button?.startParam ? { startParam: button.startParam } : {}) });
      return true;
    },
  };
  llm = new SwitchableLlm({
    text: READING_TEXT,
    usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 },
  });
  services = createServices({
    db: t.db,
    logger,
    llm,
    rng: seededRng(7),
    messenger,
    miniAppLink: 'https://t.me/ezokot_bot/app',
  });
  app = createApp({ db: t.db, logger, auth: { botToken: TEST_BOT_TOKEN }, services });
});

const headers = (id: number, start?: string) => ({
  authorization: `tma ${signInitData({ id, first_name: `U${id}`, ...(start ? { start_param: start } : {}) })}`,
  'content-type': 'application/json',
});
const call = (id: number, method: string, path: string, body?: unknown, start?: string) =>
  app.request(`/api${path}`, {
    method,
    headers: headers(id, start),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const auth = async (id: number, start?: string) => {
  const res = await call(id, 'POST', '/auth', undefined, start);
  expect(res.status).toBe(200);
  return (await res.json()) as {
    ref_code: string;
    onboarded: boolean;
    start?: { status: string; pair_id: string | null };
  };
};
const onboardVia = async (id: number, birth: string, name: string, start?: string) => {
  const res = await call(
    id,
    'POST',
    '/me/onboarding',
    { display_name: name, birth_date: birth },
    start,
  );
  expect(res.status).toBe(200);
  return (await res.json()) as { compat_pair_id?: string | null };
};
/** Готовая участница: создана и прошла онбординг. */
async function existing(id: number, birth: string, name: string) {
  await upsertUser(t.db, { id, first_name: name }, null);
  await completeOnboarding(t.db, id, { display_name: name, birth_date: birth });
}
const tarot3 = (id: number) => getBalance(t.db, id, 'tarot3');
const ledgerReasons = async (id: number) =>
  (await t.db.select().from(creditLedger).where(eq(creditLedger.userId, id)))
    .map((r) => r.reason)
    .sort();

describe('рефералка', () => {
  it('новая по ссылке: после онбординга подарок обеим и сообщения; повтор не начисляет', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const [a] = await t.db.select().from(users).where(eq(users.id, A));
    await auth(B, `ref_${a!.refCode}`);
    expect(await t.db.select().from(referrals)).toEqual([
      { inviterId: A, inviteeId: B, rewardedAt: null },
    ]);
    expect(await tarot3(B)).toBe(0);

    await onboardVia(B, BIRTH_B, 'Катя');
    await onboardVia(B, BIRTH_B, 'Катерина');
    expect(await tarot3(A)).toBe(1);
    // Подарок подруги и подарок к первому листку.
    expect(await tarot3(B)).toBe(2);
    expect(await ledgerReasons(B)).toEqual(['referral', 'welcome']);
    expect(sent.map((m) => m.userId).sort()).toEqual([A, B]);
    for (const m of sent)
      expect(m.text).not.toMatch(/бонус|начислен|реферал|\p{Extended_Pictographic}/iu);
    expect(await t.db.select().from(events).where(eq(events.name, 'gift_opened'))).toHaveLength(1);
    const evs = await t.db.select().from(events).where(eq(events.name, 'referral_rewarded'));
    expect(evs).toHaveLength(1);
    expect(
      await t.db.select().from(events).where(eq(events.name, 'onboarding_completed')),
    ).toHaveLength(1);
  });

  it('параллельный онбординг не даёт две награды', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const [a] = await t.db.select().from(users).where(eq(users.id, A));
    await auth(B, `ref_${a!.refCode}`);
    await Promise.all([
      onboardVia(B, BIRTH_B, 'Катя'),
      onboardVia(B, BIRTH_B, 'Катя'),
      onboardVia(B, BIRTH_B, 'Катя'),
    ]);
    expect(await tarot3(A)).toBe(1);
    expect(await tarot3(B)).toBe(2);
    expect(await ledgerReasons(B)).toEqual(['referral', 'welcome']);
  });

  it('существующая пользовательница по реф-ссылке награды не даёт', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const [a] = await t.db.select().from(users).where(eq(users.id, A));
    await upsertUser(t.db, { id: B, first_name: 'Катя' }, null); // уже заходила в бот
    await auth(B, `ref_${a!.refCode}`);
    await onboardVia(B, BIRTH_B, 'Катя');
    expect(await t.db.select().from(referrals)).toHaveLength(0);
    expect(await tarot3(A)).toBe(0);
    // Только подарок к первому листку, без подарка подруги.
    expect(await tarot3(B)).toBe(1);
    expect(await ledgerReasons(B)).toEqual(['welcome']);
    expect(sent).toHaveLength(0);
  });

  it('своя реф-ссылка ничего не делает; после /deleteme повторная награда невозможна', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const [a] = await t.db.select().from(users).where(eq(users.id, A));
    await auth(A, `ref_${a!.refCode}`);
    expect(await t.db.select().from(referrals)).toHaveLength(0);

    await auth(B, `ref_${a!.refCode}`);
    await onboardVia(B, BIRTH_B, 'Катя');
    await deleteAccount(t.db, B);
    await auth(B, `ref_${a!.refCode}`);
    await onboardVia(B, BIRTH_B, 'Катя');
    expect(await tarot3(A)).toBe(1);
    // Подарок к первому листку тоже один на аккаунт, удаление его не возвращает.
    expect((await ledgerReasons(B)).filter((r) => r === 'welcome')).toHaveLength(1);
    const rewards = await t.db
      .select()
      .from(creditLedger)
      .where(and(eq(creditLedger.userId, A), eq(creditLedger.reason, 'referral')));
    expect(rewards).toHaveLength(1);
  });

  it('лимит 20 наград пригласившей за 30 дней: подарок только приглашённой', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const [a] = await t.db.select().from(users).where(eq(users.id, A));
    const ids = Array.from({ length: 20 }, (_, i) => 1000 + i);
    for (const id of ids) await upsertUser(t.db, { id, first_name: 'x' }, null);
    await t.db
      .insert(referrals)
      .values(ids.map((id) => ({ inviterId: A, inviteeId: id, rewardedAt: new Date() })));

    await auth(B, `ref_${a!.refCode}`);
    await onboardVia(B, BIRTH_B, 'Катя');
    expect(await tarot3(A)).toBe(0);
    expect(await tarot3(B)).toBe(2);
    expect(sent.map((m) => m.userId)).toEqual([B]);

    const stats = (await (await call(A, 'GET', '/referrals')).json()) as Record<string, unknown>;
    expect(stats).toMatchObject({
      link: `https://t.me/ezokot_bot/app?startapp=ref_${a!.refCode}`,
      invited: 21,
      rewarded: 21,
      rewards_left: 0,
    });
  });
});

async function inviteFromA(): Promise<string> {
  const res = await call(A, 'POST', '/compat/invites');
  expect(res.status).toBe(201);
  const body = (await res.json()) as { code: string; link: string; share_text: string };
  expect(body.link).toBe(`https://t.me/ezokot_bot/app?startapp=compat_${body.code}`);
  expect(body.share_text).toContain('Маша');
  return body.code;
}

type PairJson = {
  pair_id: string;
  role: string;
  mode: string;
  partner_name: string | null;
  teaser: { id: string; status: string } | null;
  full: { id: string; status: string } | null;
  full_open: boolean;
  offer: { sku: string; stars: number; has_credit: boolean };
};
const pairOf = async (id: number, pairId: string) => {
  const res = await call(id, 'GET', `/compat/${pairId}`);
  return { res, body: res.status === 200 ? ((await res.json()) as PairJson) : null };
};

describe('совместимость по ссылке', () => {
  it('новая приглашённая: pending до онбординга, потом пара и тизер у обеих', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const code = await inviteFromA();
    const me = await auth(B, `compat_${code}`);
    expect(me.start).toEqual({ kind: 'compat', status: 'pending', pair_id: null });

    const onb = await onboardVia(B, BIRTH_B, 'Катя', `compat_${code}`);
    const pairId = onb.compat_pair_id!;
    expect(pairId).toMatch(/^[0-9a-f-]{36}$/);
    await services.runner.idle();

    const fromA = await pairOf(A, pairId);
    const fromB = await pairOf(B, pairId);
    expect(fromA.body).toMatchObject({
      role: 'owner',
      mode: 'link',
      partner_name: 'Катя',
      full_open: false,
    });
    expect(fromB.body).toMatchObject({ role: 'partner', partner_name: 'Маша' });
    expect(fromB.body!.teaser).toMatchObject({ status: 'done' });
    expect(fromB.body!.offer).toEqual({ sku: 'compat_full', stars: 75, has_credit: false });
    // Ничьих дат рождения в ответе нет.
    for (const p of [fromA, fromB]) {
      const raw = JSON.stringify(p.body);
      expect(raw).not.toContain(BIRTH_A);
      expect(raw).not.toContain(BIRTH_B);
    }
    // Reading пары открывается и стримится у второй участницы.
    const teaserId = fromA.body!.teaser!.id;
    expect((await call(B, 'GET', `/readings/${teaserId}`)).status).toBe(200);
    const stream = await call(B, 'GET', `/readings/${teaserId}/stream`);
    expect(await stream.text()).toContain('event: done');
    // История второй участницы показывает тизер пары; бесплатные лимиты автора не тронуты.
    const hist = (await (await call(B, 'GET', '/readings')).json()) as { items: { id: string }[] };
    expect(hist.items.map((r) => r.id)).toContain(teaserId);
    const meA = (await (await call(A, 'GET', '/me')).json()) as {
      limits: { free_generations_left: number };
    };
    expect(meA.limits.free_generations_left).toBe(5);
  });

  it('онбординг уже есть: пара сразу на /auth; повторное открытие той же ссылки отдаёт ту же пару', async () => {
    await existing(A, BIRTH_A, 'Маша');
    await existing(B, BIRTH_B, 'Катя');
    const code = await inviteFromA();
    const first = await auth(B, `compat_${code}`);
    expect(first.start?.status).toBe('paired');
    const again = await auth(B, `compat_${code}`);
    expect(again.start).toEqual(first.start);
    // Вторая ссылка той же пары не плодит вторую пару и второй тизер.
    const code2 = await inviteFromA();
    const third = await auth(B, `compat_${code2}`);
    expect(third.start?.pair_id).toBe(first.start?.pair_id);
    await services.runner.idle();
    expect(
      await t.db.select().from(readings).where(eq(readings.kind, 'compat_teaser')),
    ).toHaveLength(1);
  });

  it('своя ссылка не ломает профиль автора', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const code = await inviteFromA();
    const [before] = await t.db.select().from(users).where(eq(users.id, A));
    const me = await auth(A, `compat_${code}`);
    expect(me.start).toEqual({ kind: 'compat', status: 'own', pair_id: null });
    expect(me.onboarded).toBe(true);
    await onboardVia(A, BIRTH_A, 'Маша', `compat_${code}`);
    const [after] = await t.db.select().from(users).where(eq(users.id, A));
    expect(after).toMatchObject({
      birthDate: before!.birthDate,
      displayName: before!.displayName,
      startParam: before!.startParam,
      refCode: before!.refCode,
    });
    const [inv] = await t.db.select().from(compatInvites);
    expect(inv).toMatchObject({ inviteeId: null, pairId: null, usedAt: null });
    // Ссылка осталась рабочей для подруги.
    await existing(B, BIRTH_B, 'Катя');
    expect((await auth(B, `compat_${code}`)).start?.status).toBe('paired');
  });

  it('использованная ссылка не переходит к другой, посторонней пара и её reading недоступны', async () => {
    await existing(A, BIRTH_A, 'Маша');
    await existing(B, BIRTH_B, 'Катя');
    await existing(C, '1985-01-20', 'Оля');
    const code = await inviteFromA();
    const pairId = (await auth(B, `compat_${code}`)).start!.pair_id!;
    expect((await auth(C, `compat_${code}`)).start).toEqual({
      kind: 'compat',
      status: 'used',
      pair_id: null,
    });
    expect((await auth(C, 'compat_NOPE234567')).start?.status).toBe('not_found');
    await services.runner.idle();
    expect((await pairOf(C, pairId)).res.status).toBe(404);
    const [teaser] = await t.db.select().from(readings);
    expect((await call(C, 'GET', `/readings/${teaser!.id}`)).status).toBe(404);
    expect((await call(C, 'GET', `/readings/${teaser!.id}/stream`)).status).toBe(404);
    await grant(t.db, { userId: C, creditKind: 'compat', amount: 1, reason: 'admin' });
    const buy = await call(C, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'stranger-buy-1',
    });
    expect(buy.status).toBe(404);
    expect(await getBalance(t.db, C, 'compat')).toBe(1);
  });
});

describe('пары: ограничения', () => {
  it('вторая пара по ссылке на тех же двоих (в любом порядке) не вставляется', async () => {
    await existing(A, BIRTH_A, 'Маша');
    await existing(B, BIRTH_B, 'Катя');
    await t.db.insert(compatPairs).values({ userA: A, userB: B });
    await expect(t.db.insert(compatPairs).values({ userA: B, userB: A })).rejects.toThrow();
    // Ручные пары (user_b null) индекс не ограничивает.
    await t.db.insert(compatPairs).values([{ userA: A }, { userA: A }]);
  });

  it('тизер идёт в общий бесплатный потолок LLM: расход в bucket free, сверх потолка шаблон', async () => {
    await existing(A, BIRTH_A, 'Маша');
    await existing(B, BIRTH_B, 'Катя');
    const code = await inviteFromA();
    await auth(B, `compat_${code}`);
    await services.runner.idle();
    expect(llm.requests).toHaveLength(1);
    expect(await spentToday(t.db, 'free')).toBeGreaterThan(0);

    // Потолок исчерпан (0 $): следующий тизер без LLM, шаблоном.
    services = createServices({
      db: t.db,
      logger,
      llm,
      rng: seededRng(7),
      freeCapUsd: 0,
      miniAppLink: 'https://t.me/ezokot_bot/app',
    });
    app = createApp({ db: t.db, logger, auth: { botToken: TEST_BOT_TOKEN }, services });
    await existing(C, '1985-01-20', 'Оля');
    const code2 = await inviteFromA();
    await auth(C, `compat_${code2}`);
    await services.runner.idle();
    expect(llm.requests).toHaveLength(1);
    const teasers = await t.db.select().from(readings).where(eq(readings.kind, 'compat_teaser'));
    expect(teasers.map((x) => x.isFallback).sort()).toEqual([false, true]);
  });
});

describe('полный разбор пары', () => {
  async function linkedPair(): Promise<string> {
    await existing(A, BIRTH_A, 'Маша');
    await existing(B, BIRTH_B, 'Катя');
    const code = await inviteFromA();
    const pairId = (await auth(B, `compat_${code}`)).start!.pair_id!;
    await services.runner.idle();
    return pairId;
  }

  it('оплата одной открывает полный разбор обеим, вторая не платит, второй сообщение бота', async () => {
    const pairId = await linkedPair();
    await grant(t.db, { userId: B, creditKind: 'compat', amount: 1, reason: 'admin' });
    await grant(t.db, { userId: A, creditKind: 'compat', amount: 1, reason: 'admin' });

    const res = await call(B, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'buy-full-b-1',
    });
    expect(res.status).toBe(201);
    const full = ((await res.json()) as { reading: { id: string } }).reading;
    await services.runner.idle();

    const fromA = await pairOf(A, pairId);
    expect(fromA.body).toMatchObject({ full_open: true, full: { id: full.id, status: 'done' } });
    expect((await call(A, 'GET', `/readings/${full.id}`)).status).toBe(200);

    // Вторая участница жмёт «Открыть»: тот же reading, кредит не списан.
    const second = await call(A, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'buy-full-a-1',
    });
    expect(second.status).toBe(200);
    expect(((await second.json()) as { reading: { id: string } }).reading.id).toBe(full.id);
    expect(await getBalance(t.db, A, 'compat')).toBe(1);
    expect(await getBalance(t.db, B, 'compat')).toBe(0);

    expect(sent).toEqual([expect.objectContaining({ userId: A, startParam: `pair_${pairId}` })]);
  });

  it('обе покупают одновременно: списан ровно один кредит', async () => {
    const pairId = await linkedPair();
    await grant(t.db, { userId: A, creditKind: 'compat', amount: 1, reason: 'admin' });
    await grant(t.db, { userId: B, creditKind: 'compat', amount: 1, reason: 'admin' });
    const [ra, rb] = await Promise.all([
      call(A, 'POST', '/readings', {
        kind: 'compat_full',
        pair_id: pairId,
        idempotency_key: 'race-a-1234',
      }),
      call(B, 'POST', '/readings', {
        kind: 'compat_full',
        pair_id: pairId,
        idempotency_key: 'race-b-1234',
      }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 201]);
    await services.runner.idle();
    expect((await getBalance(t.db, A, 'compat')) + (await getBalance(t.db, B, 'compat'))).toBe(1);
    expect(await t.db.select().from(readings).where(eq(readings.kind, 'compat_full'))).toHaveLength(
      1,
    );
  });

  it('повтор упавшего: reading переходит к купившей заново, сообщение получает первая', async () => {
    const pairId = await linkedPair();
    await grant(t.db, { userId: A, creditKind: 'compat', amount: 1, reason: 'admin' });
    await grant(t.db, { userId: B, creditKind: 'compat', amount: 1, reason: 'admin' });

    llm.set({ text: READING_TEXT, failAfterChunks: 2 });
    const first = await call(A, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'full-a-fails',
    });
    expect(first.status).toBe(201);
    const id = ((await first.json()) as { reading: { id: string } }).reading.id;
    await services.runner.idle();
    expect((await pairOf(B, pairId)).body).toMatchObject({ full_open: false });
    expect(await getBalance(t.db, A, 'compat')).toBe(1); // возврат за упавший
    expect(sent).toEqual([]);

    llm.set({ text: READING_TEXT });
    const retry = await call(B, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'full-b-retry',
    });
    expect(retry.status).toBe(200);
    expect(((await retry.json()) as { reading: { id: string } }).reading.id).toBe(id);
    await services.runner.idle();

    const [row] = await t.db.select().from(readings).where(eq(readings.id, id));
    expect(row).toMatchObject({ userId: B, idempotencyKey: 'full-b-retry', status: 'done' });
    expect(await getBalance(t.db, B, 'compat')).toBe(0);
    expect(await getBalance(t.db, A, 'compat')).toBe(1);
    // «Разбор открыт» уходит той, что не платила за удачную попытку.
    expect(sent).toEqual([expect.objectContaining({ userId: A, startParam: `pair_${pairId}` })]);
    // Повтор того же запроса B идемпотентен.
    const again = await call(B, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'full-b-retry',
    });
    expect(again.status).toBe(200);
    expect(await getBalance(t.db, B, 'compat')).toBe(0);
  });

  it('/deleteme автора пары: пара остаётся у купившей, вернувшаяся автор её не видит', async () => {
    const pairId = await linkedPair();
    await grant(t.db, { userId: B, creditKind: 'compat', amount: 1, reason: 'admin' });
    const res = await call(B, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'buy-full-b-del',
    });
    const full = ((await res.json()) as { reading: { id: string } }).reading;
    await services.runner.idle();
    expect((await call(A, 'GET', `/readings/${full.id}`)).status).toBe(200);

    await deleteAccount(t.db, A);
    const [pair] = await t.db.select().from(compatPairs).where(eq(compatPairs.id, pairId));
    expect(pair).toMatchObject({ userA: B, userB: null });

    // Вернулась тем же Telegram-аккаунтом и прошла онбординг заново.
    await auth(A);
    await onboardVia(A, BIRTH_A, 'Маша');
    expect((await pairOf(A, pairId)).res.status).toBe(404);
    expect((await call(A, 'GET', `/readings/${full.id}`)).status).toBe(404);
    expect((await call(A, 'POST', `/share/${full.id}`)).status).toBe(404);
    const list = (await (await call(A, 'GET', '/compat')).json()) as { items: unknown[] };
    expect(list.items).toEqual([]);

    // У купившей пара и разбор на месте.
    const fromB = await pairOf(B, pairId);
    expect(fromB.body).toMatchObject({ role: 'owner', full_open: true, partner_name: null });
    expect((await call(B, 'GET', `/readings/${full.id}`)).status).toBe(200);
  });

  it('без кредита: 402 на compat_full', async () => {
    const pairId = await linkedPair();
    const res = await call(A, 'POST', '/readings', {
      kind: 'compat_full',
      pair_id: pairId,
      idempotency_key: 'no-credit-full',
    });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ sku: 'compat_full' });
  });

  it('pair_id только у compat_full, compat_full без pair_id: 400', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const noPair = await call(A, 'POST', '/readings', {
      kind: 'compat_full',
      idempotency_key: 'no-pair-1',
    });
    expect(noPair.status).toBe(400);
    const wrong = await call(A, 'POST', '/readings', {
      kind: 'tarot3',
      pair_id: '0b9e3f7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b',
      idempotency_key: 'wrong-pair-1',
    });
    expect(wrong.status).toBe(400);
  });
});

describe('ручная пара', () => {
  it('тизер сразу, та же дата второй раз даёт ту же пару, дата наружу не уходит', async () => {
    await existing(A, BIRTH_A, 'Маша');
    const body = { partner_name: 'Дима', partner_birth: '1989-08-08' };
    const first = await call(A, 'POST', '/compat/manual', body);
    expect(first.status).toBe(201);
    const { pair_id } = (await first.json()) as { pair_id: string };
    const second = await call(A, 'POST', '/compat/manual', { ...body, partner_name: 'Дмитрий' });
    expect(((await second.json()) as { pair_id: string }).pair_id).toBe(pair_id);
    await services.runner.idle();

    const { body: view } = await pairOf(A, pair_id);
    expect(view).toMatchObject({ mode: 'manual', role: 'owner', partner_name: 'Дмитрий' });
    expect(view!.teaser).toMatchObject({ status: 'done' });
    expect(JSON.stringify(view)).not.toContain('1989-08-08');

    const list = (await (await call(A, 'GET', '/compat')).json()) as {
      items: { pair_id: string }[];
    };
    expect(list.items.map((p) => p.pair_id)).toEqual([pair_id]);
    expect(
      (await call(A, 'POST', '/compat/manual', { partner_name: 'X', partner_birth: '2030-01-01' }))
        .status,
    ).toBe(400);
  });

  it('без онбординга ручная пара и приглашение недоступны', async () => {
    await upsertUser(t.db, { id: A, first_name: 'Маша' }, null);
    expect((await call(A, 'POST', '/compat/invites')).status).toBe(403);
    expect(
      (await call(A, 'POST', '/compat/manual', { partner_name: 'Д', partner_birth: '1989-08-08' }))
        .status,
    ).toBe(403);
  });
});
