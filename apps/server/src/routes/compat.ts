import { CompatManualRequest } from '@ezokot/contracts';
import { Hono } from 'hono';
import { z } from 'zod';
import { authMiddleware, requireOnboarded, type AuthConfig } from '../auth/middleware';
import { AppError } from '../errors';
import {
  createInvite,
  createManualPair,
  getPairView,
  listPairs,
  type CompatDeps,
} from '../modules/compat/compat';
import { refLink } from '../modules/notify/links';
import { REFERRAL_SHARE_TEXT, referralStats } from '../modules/referrals/referrals';
import type { AppEnv } from '../types';
import { parseBody } from './parse';

export interface CompatRoutesDeps extends CompatDeps {
  auth: AuthConfig;
}

const pairId = z.uuid();

/** `/compat*` (совместимость) и `/referrals` (реферальная ссылка). Логика в modules/compat, referrals. */
export function compatRoutes(deps: CompatRoutesDeps) {
  const r = new Hono<AppEnv>();
  const guard = [authMiddleware(deps.db, deps.auth), requireOnboarded] as const;
  for (const path of ['/compat', '/compat/*', '/referrals', '/referrals/*']) r.use(path, ...guard);

  r.get('/compat', async (c) => c.json({ items: await listPairs(deps.db, c.var.user) }));

  r.post('/compat/invites', async (c) => c.json(await createInvite(deps, c.var.user), 201));

  r.post('/compat/manual', async (c) => {
    const req = await parseBody(c.req.raw, CompatManualRequest);
    const res = await createManualPair(deps, c.var.user, req);
    return c.json({ pair_id: res.pairId }, 201);
  });

  r.get('/compat/:pair_id', async (c) => {
    const id = pairId.safeParse(c.req.param('pair_id'));
    if (!id.success) throw new AppError('not_found', 'Не нашла такую пару', 404);
    return c.json(await getPairView(deps.db, c.var.user, id.data));
  });

  r.get('/referrals', async (c) =>
    c.json(await referralStats(deps.db, c.var.user, deps.miniAppLink)),
  );

  // Prepared-сообщение со своей реферальной ссылкой для `shareMessage`.
  r.post('/referrals/share', async (c) => {
    const user = c.var.user;
    const id = deps.share
      ? await deps.share.prepare(user.id, {
          id: `ref_${Date.now().toString(36)}`,
          title: 'Подарок от подруги',
          text: REFERRAL_SHARE_TEXT,
          buttonText: 'Открыть мурмантру',
          url: refLink(deps.miniAppLink, user.refCode),
        })
      : null;
    return c.json({ prepared_message_id: id });
  });

  return r;
}
