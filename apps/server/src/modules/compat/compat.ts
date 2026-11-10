import {
  COMPAT_START_PREFIX,
  type CompatInviteResponse,
  type CompatManualRequest,
  type CompatPair,
  type CompatPairBrief,
  type StartOutcome,
} from '@ezokot/contracts';
import { CATALOG } from '@ezokot/core';
import { randomInt } from 'node:crypto';
import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Db, DbOrTx, Tx } from '../../db/client';
import { compatInvites, compatPairs, readings, users } from '../../db/schema';
import { AppError } from '../../errors';
import { getBalance } from '../credits/credits';
import { track } from '../analytics/events';
import { compatLink } from '../notify/links';
import type { ShareApi } from '../notify/messenger';
import { computeCompatInput } from '../readings/compute';
import { toReadingView } from '../readings/readings';
import { validateBirthDate, type User } from '../users/users';

/**
 * Совместимость по ссылке и вручную (docs/business-processes.md 2.6).
 *
 * Пара по ссылке: А создаёт invite (`POST /compat/invites`), Б открывает
 * `startapp=compat_<code>`. Первое открытие закрепляет invite за Б атомарно
 * (`invitee_id is null and used_at is null`), поэтому чужой использованный invite не переходит
 * к другой. Пара и бесплатный тизер появляются, когда дата рождения есть у обеих (Б могла ещё не
 * пройти онбординг). Своя ссылка ничего не меняет.
 *
 * Reading принадлежит паре: тизер и полный разбор по одному на пару (уникальные индексы),
 * доступ у `user_a` и `user_b`. Даты рождения второго человека наружу не отдаём никогда.
 */

export interface CompatDeps {
  db: Db;
  runner: { start(readingId: string): void };
  /** `MINI_APP_LINK`: база ссылок-приглашений. */
  miniAppLink: string;
  /** Prepared-сообщение для `shareMessage`; без него клиент шарит ссылкой. */
  share?: ShareApi;
  now?: () => Date;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const CODE_LENGTH = 10;
const CODE_FORMAT = /^[A-Z2-9]{6,16}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Анти-абьюз: сколько ссылок и ручных пар можно создать за сутки. */
export const INVITES_PER_DAY = 30;
export const MANUAL_PAIRS_PER_DAY = 10;

export function generateInviteCode(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/** Код из `compat_<code>`: undefined, если параметр не про совместимость; null, если кривой. */
export function compatCodeFromStart(
  startParam: string | null | undefined,
): string | null | undefined {
  if (!startParam?.startsWith(COMPAT_START_PREFIX)) return undefined;
  const code = startParam.slice(COMPAT_START_PREFIX.length);
  return CODE_FORMAT.test(code) ? code : null;
}

const limitReached = (m: string) => new AppError('limit_reached', m, 429);

export function inviteShareText(name: string | null): string {
  const who = name?.trim() ? name.trim() : 'Подруга';
  return `${who} зовёт проверить вашу совместимость по матрице судьбы ✨ Открой ссылку, и вы обе увидите, что у вас в паре.`;
}

// ---------- создание ----------

export async function createInvite(
  deps: CompatDeps,
  user: User,
  genCode: () => string = generateInviteCode,
): Promise<CompatInviteResponse> {
  const now = deps.now?.() ?? new Date();
  const [cnt] = await deps.db
    .select({ n: sql<string>`count(*)` })
    .from(compatInvites)
    .where(
      and(
        eq(compatInvites.ownerId, user.id),
        gt(compatInvites.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if (Number(cnt?.n ?? 0) >= INVITES_PER_DAY) {
    throw limitReached('На сегодня ссылок хватит, попробуй завтра');
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = genCode();
    const rows = await deps.db
      .insert(compatInvites)
      .values({ code, ownerId: user.id })
      .onConflictDoNothing()
      .returning({ code: compatInvites.code });
    if (rows.length > 0) {
      await track(deps.db, user.id, 'compat_invite_created');
      const link = compatLink(deps.miniAppLink, code);
      const text = inviteShareText(user.displayName);
      const prepared = deps.share
        ? await deps.share.prepare(user.id, {
            id: `compat_${code}`,
            title: 'Проверим совместимость?',
            text,
            buttonText: 'Открыть совместимость',
            url: link,
          })
        : null;
      return { code, link, share_text: text, prepared_message_id: prepared };
    }
  }
  throw new Error('не удалось сгенерировать уникальный код приглашения');
}

/** Тизер пары: бесплатный, один на пару. Возвращает id, если вставили новый. */
async function ensureTeaser(
  tx: Tx,
  pair: { id: string; userA: number },
  birthA: string,
  birthB: string,
): Promise<string | null> {
  const rows = await tx
    .insert(readings)
    .values({
      // Владелец строки — автор пары; доступ у обеих через pair_id.
      userId: pair.userA,
      pairId: pair.id,
      kind: 'compat_teaser',
      source: 'free',
      status: 'pending',
      input: computeCompatInput(birthA, birthB),
    })
    .onConflictDoNothing()
    .returning({ id: readings.id });
  return rows[0]?.id ?? null;
}

interface Paired {
  pairId: string;
  /** Новый тизер: runner запускается после коммита. */
  teaserId: string | null;
}

/**
 * Пара по занятому invite. Обеим нужна дата рождения. Если пара этих двух людей уже есть
 * (другая ссылка, любой порядок), используем её: второй полный разбор не понадобится.
 */
async function pairInvite(
  tx: Tx,
  invite: typeof compatInvites.$inferSelect,
  invitee: { id: number; birthDate: string | null },
): Promise<Paired | null> {
  if (!invitee.birthDate) return null;
  const [owner] = await tx
    .select({ id: users.id, birthDate: users.birthDate, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, invite.ownerId));
  if (!owner || owner.deletedAt || !owner.birthDate) return null;

  let pairId = invite.pairId;
  if (!pairId) {
    const findPair = async () => {
      const [existing] = await tx
        .select({ id: compatPairs.id })
        .from(compatPairs)
        .where(
          or(
            and(eq(compatPairs.userA, owner.id), eq(compatPairs.userB, invitee.id)),
            and(eq(compatPairs.userA, invitee.id), eq(compatPairs.userB, owner.id)),
          ),
        )
        .orderBy(compatPairs.createdAt)
        .limit(1);
      return existing?.id ?? null;
    };
    pairId = await findPair();
    if (!pairId) {
      // Уникальный индекс compat_pairs_link_unique (least/greatest): параллельная вставка той же
      // пары (две ссылки в обе стороны одновременно) не создаст вторую, берём уже вставленную.
      const [created] = await tx
        .insert(compatPairs)
        .values({ userA: owner.id, userB: invitee.id })
        .onConflictDoNothing()
        .returning({ id: compatPairs.id });
      pairId = created?.id ?? (await findPair());
      if (!pairId) throw new Error('insert compat pair returned nothing');
    }
    await tx.update(compatInvites).set({ pairId }).where(eq(compatInvites.code, invite.code));
    await track(tx, invitee.id, 'compat_paired', { inviter_id: owner.id, mode: 'link' });
  }

  const [pair] = await tx
    .select({ id: compatPairs.id, userA: compatPairs.userA, userB: compatPairs.userB })
    .from(compatPairs)
    .where(eq(compatPairs.id, pairId));
  if (!pair) return null;
  // Даты в порядке пары (матрица пары симметрична, но держим порядок явно).
  const birthA = pair.userA === owner.id ? owner.birthDate : invitee.birthDate;
  const birthB = pair.userA === owner.id ? invitee.birthDate : owner.birthDate;
  const teaserId = await ensureTeaser(tx, pair, birthA, birthB);
  return { pairId, teaserId };
}

export interface StartResult {
  outcome: StartOutcome;
  teaserIds: string[];
}

/**
 * `compat_<code>` из initData (`POST /auth`, онбординг) или из `/start` бота. Своя ссылка и
 * чужая использованная ничего не меняют. Возвращает undefined, если параметр не про совместимость.
 */
export async function acceptCompatStart(
  deps: Pick<CompatDeps, 'db' | 'runner' | 'now'>,
  user: User,
  startParam: string | null | undefined,
): Promise<StartOutcome | undefined> {
  const code = compatCodeFromStart(startParam);
  if (code === undefined) return undefined;
  const outcome = (status: StartOutcome['status'], pairId: string | null = null): StartOutcome => ({
    kind: 'compat',
    status,
    pair_id: pairId,
  });
  if (code === null) return outcome('not_found');
  const now = deps.now?.() ?? new Date();

  const res = await deps.db.transaction(async (tx): Promise<StartResult> => {
    const [invite] = await tx
      .select()
      .from(compatInvites)
      .where(eq(compatInvites.code, code))
      .for('update');
    if (!invite) return { outcome: outcome('not_found'), teaserIds: [] };
    if (invite.ownerId === user.id) return { outcome: outcome('own'), teaserIds: [] };
    if (invite.inviteeId !== null && invite.inviteeId !== user.id) {
      return { outcome: outcome('used'), teaserIds: [] };
    }
    if (invite.inviteeId === null) {
      // used_at остаётся и после /deleteme приглашённой: освобождённый invite не переходит к другой.
      if (invite.usedAt !== null) return { outcome: outcome('used'), teaserIds: [] };
      await tx
        .update(compatInvites)
        .set({ inviteeId: user.id, usedAt: now })
        .where(eq(compatInvites.code, code));
      invite.inviteeId = user.id;
    }
    const paired = await pairInvite(tx, invite, user);
    if (!paired) return { outcome: outcome('pending'), teaserIds: [] };
    return {
      outcome: outcome('paired', paired.pairId),
      teaserIds: paired.teaserId ? [paired.teaserId] : [],
    };
  });
  // Ссылку открыла не автор (в т.ч. повторно): воронка вирусного цикла 2.6.
  if (res.outcome.status !== 'not_found' && res.outcome.status !== 'own') {
    await track(deps.db, user.id, 'compat_invite_opened', { status: res.outcome.status });
  }
  for (const id of res.teaserIds) deps.runner.start(id);
  return res.outcome;
}

/**
 * После онбординга: invite, занятые ею раньше (открыла ссылку до того, как ввела дату),
 * превращаются в пары. Возвращает id последней пары или null.
 */
export async function pairClaimedInvites(
  deps: Pick<CompatDeps, 'db' | 'runner'>,
  user: User,
): Promise<string | null> {
  const res = await deps.db.transaction(async (tx) => {
    const claimed = await tx
      .select()
      .from(compatInvites)
      .where(and(eq(compatInvites.inviteeId, user.id), isNull(compatInvites.pairId)))
      .orderBy(compatInvites.usedAt)
      .for('update');
    let last: string | null = null;
    const teaserIds: string[] = [];
    for (const invite of claimed) {
      const paired = await pairInvite(tx, invite, user);
      if (!paired) continue;
      last = paired.pairId;
      if (paired.teaserId) teaserIds.push(paired.teaserId);
    }
    return { last, teaserIds };
  });
  for (const id of res.teaserIds) deps.runner.start(id);
  return res.last;
}

/**
 * Ручная пара «я и он». Та же дата второго человека у той же пользовательницы даёт ту же пару
 * (матрица пары считается только по датам): второй раз за полный разбор она не заплатит.
 */
export async function createManualPair(
  deps: CompatDeps,
  user: User,
  req: CompatManualRequest,
): Promise<{ pairId: string }> {
  const now = deps.now?.() ?? new Date();
  validateBirthDate(req.partner_birth, now);
  if (!user.birthDate) throw new AppError('not_onboarded', 'Сначала расскажи немного о себе', 403);
  const birthA = user.birthDate;

  const res = await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: compatPairs.id, userA: compatPairs.userA })
      .from(compatPairs)
      .where(
        and(
          eq(compatPairs.userA, user.id),
          isNull(compatPairs.userB),
          eq(compatPairs.partnerBirth, req.partner_birth),
        ),
      )
      .for('update');
    if (existing) {
      await tx
        .update(compatPairs)
        .set({ partnerName: req.partner_name })
        .where(eq(compatPairs.id, existing.id));
      const teaserId = await ensureTeaser(tx, existing, birthA, req.partner_birth);
      return { pairId: existing.id, teaserId };
    }
    const [cnt] = await tx
      .select({ n: sql<string>`count(*)` })
      .from(compatPairs)
      .where(
        and(
          eq(compatPairs.userA, user.id),
          isNull(compatPairs.userB),
          gt(compatPairs.createdAt, new Date(now.getTime() - DAY_MS)),
        ),
      );
    if (Number(cnt?.n ?? 0) >= MANUAL_PAIRS_PER_DAY) {
      throw limitReached('На сегодня пар хватит, продолжим завтра');
    }
    const [pair] = await tx
      .insert(compatPairs)
      .values({ userA: user.id, partnerName: req.partner_name, partnerBirth: req.partner_birth })
      .returning({ id: compatPairs.id, userA: compatPairs.userA });
    if (!pair) throw new Error('insert compat pair returned nothing');
    await track(tx, user.id, 'compat_paired', { mode: 'manual' });
    const teaserId = await ensureTeaser(tx, pair, birthA, req.partner_birth);
    return { pairId: pair.id, teaserId };
  });
  if (res.teaserId) deps.runner.start(res.teaserId);
  return { pairId: res.pairId };
}

// ---------- чтение ----------

export type PairRow = typeof compatPairs.$inferSelect;

/** Пара, в которой она участница. Чужая и несуществующая отвечают одинаково 404. */
export async function getMemberPair(db: DbOrTx, userId: number, pairId: string): Promise<PairRow> {
  const [pair] = await db
    .select()
    .from(compatPairs)
    .where(
      and(
        eq(compatPairs.id, pairId),
        or(eq(compatPairs.userA, userId), eq(compatPairs.userB, userId)),
      ),
    );
  if (!pair) throw new AppError('not_found', 'Не нашла такую пару', 404);
  return pair;
}

/**
 * Даты рождения пары для расчёта (только на сервере). null: второй человек удалил аккаунт.
 */
export async function pairBirthDates(
  db: DbOrTx,
  pair: PairRow,
): Promise<{ a: string; b: string } | null> {
  const ids = [pair.userA, ...(pair.userB !== null ? [pair.userB] : [])];
  const rows = await db
    .select({ id: users.id, birthDate: users.birthDate })
    .from(users)
    .where(inArray(users.id, ids));
  const birth = (id: number) => rows.find((r) => r.id === id)?.birthDate ?? null;
  const a = birth(pair.userA);
  const b = pair.userB !== null ? birth(pair.userB) : pair.partnerBirth;
  return a && b ? { a, b } : null;
}

/** Второй участник пары для сообщения бота (только пара по ссылке). */
export function otherMember(pair: Pick<PairRow, 'userA' | 'userB'>, userId: number): number | null {
  if (pair.userB === null) return null;
  return pair.userA === userId ? pair.userB : pair.userA;
}

async function displayNames(db: DbOrTx, ids: number[]): Promise<Map<number, string | null>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, displayName: users.displayName, deletedAt: users.deletedAt })
    .from(users)
    .where(inArray(users.id, ids));
  return new Map(rows.map((r) => [r.id, r.deletedAt ? null : r.displayName]));
}

/**
 * Имена пары для карточки сторис: автор пары и вторая участница (или имя из ручного ввода).
 * Порядок не зависит от того, кто делится: картинка у reading пары одна на двоих.
 */
export async function pairDisplayNames(
  db: DbOrTx,
  pairId: string,
): Promise<[string | null, string | null]> {
  const [pair] = await db.select().from(compatPairs).where(eq(compatPairs.id, pairId));
  if (!pair) return [null, null];
  const names = await displayNames(db, [pair.userA, ...(pair.userB !== null ? [pair.userB] : [])]);
  return [names.get(pair.userA) ?? null, partnerNameFor(pair, pair.userA, names)];
}

function partnerNameFor(pair: PairRow, userId: number, names: Map<number, string | null>) {
  if (pair.userB === null) return pair.partnerName;
  const other = pair.userA === userId ? pair.userB : pair.userA;
  return names.get(other) ?? null;
}

const roleOf = (pair: PairRow, userId: number) => (pair.userA === userId ? 'owner' : 'partner');
const modeOf = (pair: PairRow) => (pair.userB === null && pair.partnerBirth ? 'manual' : 'link');

export async function getPairView(db: DbOrTx, user: User, pairId: string): Promise<CompatPair> {
  const pair = await getMemberPair(db, user.id, pairId);
  const [rows, names, balance] = await Promise.all([
    db
      .select()
      .from(readings)
      .where(
        and(eq(readings.pairId, pair.id), inArray(readings.kind, ['compat_teaser', 'compat_full'])),
      ),
    displayNames(db, [pair.userA, ...(pair.userB !== null ? [pair.userB] : [])]),
    getBalance(db, user.id, 'compat'),
  ]);
  const teaser = rows.find((r) => r.kind === 'compat_teaser');
  const full = rows.find((r) => r.kind === 'compat_full');
  const sku = CATALOG.compat_full;
  return {
    pair_id: pair.id,
    role: roleOf(pair, user.id),
    mode: modeOf(pair),
    partner_name: partnerNameFor(pair, user.id, names),
    teaser: teaser ? toReadingView(teaser) : null,
    full: full ? toReadingView(full) : null,
    full_open: !!full && full.status !== 'failed',
    offer: { sku: sku.id, stars: sku.stars, has_credit: balance > 0 },
    created_at: pair.createdAt.toISOString(),
  };
}

/** Пары участницы, новые сверху (до 50). */
export async function listPairs(db: DbOrTx, user: User): Promise<CompatPairBrief[]> {
  const pairs = await db
    .select()
    .from(compatPairs)
    .where(or(eq(compatPairs.userA, user.id), eq(compatPairs.userB, user.id)))
    .orderBy(desc(compatPairs.createdAt))
    .limit(50);
  if (pairs.length === 0) return [];
  const ids = pairs.map((p) => p.id);
  const [fulls, names] = await Promise.all([
    db
      .select({ pairId: readings.pairId })
      .from(readings)
      .where(
        and(
          inArray(readings.pairId, ids),
          eq(readings.kind, 'compat_full'),
          sql`${readings.status} <> 'failed'`,
          isNotNull(readings.pairId),
        ),
      ),
    displayNames(db, [
      ...new Set(pairs.flatMap((p) => [p.userA, ...(p.userB !== null ? [p.userB] : [])])),
    ]),
  ]);
  const open = new Set(fulls.map((f) => f.pairId));
  return pairs.map((p) => ({
    pair_id: p.id,
    role: roleOf(p, user.id),
    mode: modeOf(p),
    partner_name: partnerNameFor(p, user.id, names),
    full_open: open.has(p.id),
    created_at: p.createdAt.toISOString(),
  }));
}
