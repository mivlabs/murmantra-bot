import { CREDIT_KINDS, type CreditKind } from '@ezokot/core';
import type { Bot, Context } from 'grammy';
import type { Db } from '../db/client';
import type { Logger } from '../logger';
import { getBalances, grant } from '../modules/credits/credits';
import { track } from '../modules/analytics/events';
import {
  computeSpend,
  computeStats,
  formatSpend,
  formatStats,
  statsRange,
} from '../modules/analytics/stats';
import type { PaymentsApi } from '../modules/payments/api';
import { listUserPayments, refund } from '../modules/payments/payments';
import { getUser } from '../modules/users/users';
import { isAdmin } from './admin';

export interface AdminCommandsDeps {
  db: Db;
  logger: Logger;
  adminIds: readonly number[];
  api: PaymentsApi;
  /** Часы для /stats и /spend (тесты подменяют). */
  now?: () => Date;
}

/** `/stats [days]`: по умолчанию 7, не больше 90. */
export const STATS_DEFAULT_DAYS = 7;
export const STATS_MAX_DAYS = 90;
/** `/spend`: расходы LLM за столько дней. */
export const SPEND_DAYS = 7;

/** Верхняя граница `/grant` за раз: защита от опечатки вроде `/grant 1 tarot3 1000`. */
export const GRANT_MAX = 100;

const isCreditKind = (s: string): s is CreditKind =>
  (CREDIT_KINDS as readonly string[]).includes(s);

function args(ctx: Context): string[] {
  const m = typeof ctx.match === 'string' ? ctx.match : '';
  return m.trim().split(/\s+/).filter(Boolean);
}

function parseUserId(s: string | undefined): number | null {
  if (!s || !/^\d{1,15}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const fmtDate = (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ');

const formatBalances = (b: Record<string, number>) => {
  const parts = Object.entries(b).map(([k, v]) => `${k}: ${v}`);
  return parts.length ? parts.join(', ') : 'пусто';
};

/**
 * Админ-команды: `/refund`, `/grant`, `/user`, `/stats [days]`, `/spend`. Не-админам бот не отвечает вовсе, будто команды
 * нет. В меню команд их тоже нет.
 */
export function registerAdminCommands(bot: Bot, deps: AdminCommandsDeps): void {
  const { db, logger } = deps;
  const now = deps.now ?? (() => new Date());
  const priv = bot.chatType('private');

  const adminOnly =
    (fn: (ctx: Context, adminId: number) => Promise<unknown>) => async (ctx: Context) => {
      const from = ctx.from;
      if (!from || !(await isAdmin(db, deps.adminIds, from.id))) return;
      await fn(ctx, from.id);
    };

  priv.command(
    'refund',
    adminOnly(async (ctx, adminId) => {
      const [chargeId] = args(ctx);
      if (!chargeId) {
        await ctx.reply('Формат: /refund <charge_id>. charge_id есть в /user <id>.');
        return;
      }
      let res;
      try {
        res = await refund({ db, api: deps.api }, chargeId, adminId);
      } catch (err) {
        logger.error(
          { adminId, err: err instanceof Error ? err.name : 'unknown' },
          'refund failed',
        );
        const reason = err instanceof Error ? err.message : 'неизвестная ошибка';
        await ctx.reply(`Возврат не прошёл: ${reason}. В базе ничего не поменялось.`);
        return;
      }
      if (res.status === 'not_found') await ctx.reply('Платёж с таким charge_id не найден.');
      else if (res.status === 'already_refunded') await ctx.reply('Этот платёж уже возвращён.');
      else {
        logger.info({ adminId, userId: res.userId, sku: res.sku }, 'payment refunded');
        await ctx.reply(
          `Вернула ${res.stars} ⭐ пользователю ${res.userId} (${res.sku}). ` +
            `Списано неиспользованных кредитов: ${res.debited}.`,
        );
      }
    }),
  );

  priv.command(
    'grant',
    adminOnly(async (ctx, adminId) => {
      const [rawUser, kind, rawN] = args(ctx);
      const userId = parseUserId(rawUser);
      const n = rawN && /^\d+$/.test(rawN) ? Number(rawN) : NaN;
      if (
        !userId ||
        !kind ||
        !isCreditKind(kind) ||
        !Number.isInteger(n) ||
        n < 1 ||
        n > GRANT_MAX
      ) {
        await ctx.reply(
          `Формат: /grant <user_id> <credit_kind> <n>, n от 1 до ${GRANT_MAX}.\n` +
            `Виды: ${CREDIT_KINDS.join(', ')}`,
        );
        return;
      }
      const user = await getUser(db, userId);
      if (!user || user.deletedAt) {
        await ctx.reply(`Пользователь ${userId} не найден.`);
        return;
      }
      await db.transaction(async (tx) => {
        await grant(tx, { userId, creditKind: kind, amount: n, reason: 'admin' });
        await track(tx, userId, 'admin_grant', {
          credit_kind: kind,
          amount: n,
          admin_id: adminId,
        });
      });
      logger.info({ adminId, userId, kind, n }, 'admin grant');
      const balances = await getBalances(db, userId);
      await ctx.reply(
        `Начислила ${n} × ${kind} пользователю ${userId}.\nБаланс: ${formatBalances(balances)}`,
      );
    }),
  );

  priv.command(
    'user',
    adminOnly(async (ctx) => {
      const userId = parseUserId(args(ctx)[0]);
      if (!userId) {
        await ctx.reply('Формат: /user <user_id>');
        return;
      }
      const user = await getUser(db, userId);
      if (!user) {
        await ctx.reply(`Пользователь ${userId} не найден.`);
        return;
      }
      const [balances, pays] = await Promise.all([
        getBalances(db, userId),
        listUserPayments(db, userId),
      ]);
      const lines = [
        `Пользователь ${user.id}${user.username ? ` (@${user.username})` : ''}`,
        `Создан: ${fmtDate(user.createdAt)}`,
        `Онбординг: ${user.onboardedAt ? fmtDate(user.onboardedAt) : 'нет'}`,
        ...(user.deletedAt ? [`Удалён: ${fmtDate(user.deletedAt)}`] : []),
        `Баланс: ${formatBalances(balances)}`,
        '',
        pays.length ? `Покупки (последние ${pays.length}):` : 'Покупок нет.',
        ...pays.map(
          (p) => `• ${fmtDate(p.createdAt)} ${p.sku} ${p.stars} ⭐ ${p.status}\n  ${p.chargeId}`,
        ),
      ];
      await ctx.reply(lines.join('\n'));
    }),
  );
  priv.command(
    'stats',
    adminOnly(async (ctx) => {
      const [raw] = args(ctx);
      const days =
        raw === undefined ? STATS_DEFAULT_DAYS : /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(days) || days < 1 || days > STATS_MAX_DAYS) {
        await ctx.reply(
          `Формат: /stats [дней], от 1 до ${STATS_MAX_DAYS}, по умолчанию ${STATS_DEFAULT_DAYS}.`,
        );
        return;
      }
      const stats = await computeStats(db, statsRange(days, now()));
      await ctx.reply(formatStats(stats, days));
    }),
  );

  priv.command(
    'spend',
    adminOnly(async (ctx) => {
      await ctx.reply(formatSpend(await computeSpend(db, SPEND_DAYS, now()), SPEND_DAYS));
    }),
  );
}
