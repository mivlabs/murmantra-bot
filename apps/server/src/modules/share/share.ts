import type { ShareResponse } from '@ezokot/contracts';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { readings } from '../../db/schema';
import { AppError } from '../../errors';
import type { Logger } from '../../logger';
import { pairDisplayNames } from '../compat/compat';
import { refLink } from '../notify/links';
import type { ShareApi } from '../notify/messenger';
import { getOwnReading, type ReadingRow } from '../readings/readings';
import { localDate } from '../readings/time';
import { randomKey, type Storage } from '../storage/storage';
import type { User } from '../users/users';
import { createSemaphore, RENDER_CONCURRENCY, type RateLimiter, type Semaphore } from './limits';
import { buildShareModel, type ShareCardModel } from './model';
import { renderShareCard, type RenderResult } from './render';
import { clamp, displayLink } from './text';

export interface ShareDeps {
  db: Db;
  storage: Storage;
  /** `MINI_APP_LINK`: подпись на карточке и база реферальной ссылки виджета. */
  miniAppLink: string;
  share?: ShareApi;
  /** Подмена рендера в тестах (по умолчанию satori + resvg). */
  render?: (m: ShareCardModel) => Promise<RenderResult>;
  logger?: Pick<Logger, 'info' | 'warn'>;
  /** Лимит `POST /api/share` на пользовательницу (429). Без него не ограничено. */
  rateLimit?: RateLimiter;
  /** Кэш prepared-сообщений: `savePreparedInlineMessage` не на каждый запрос. */
  preparedCache?: PreparedCache;
  /** Одновременные рендеры; по умолчанию общий на процесс семафор на RENDER_CONCURRENCY. */
  renderSlots?: Semaphore;
}

/** Общий на процесс: рендер грузит CPU, параллельные запросы ждут в очереди. */
const defaultRenderSlots = createSemaphore(RENDER_CONCURRENCY);

/**
 * Prepared-сообщения Telegram живут ограниченное время (`expiration_date`), держим их меньше.
 * Ключ: пользовательница + картинка (текст и ссылка у неё для этой картинки те же).
 */
export const PREPARED_TTL_MS = 60 * 60 * 1000;

export function createPreparedCache(ttlMs = PREPARED_TTL_MS, now: () => number = Date.now) {
  const items = new Map<string, { id: string; until: number }>();
  return {
    get(key: string): string | null {
      const hit = items.get(key);
      if (!hit) return null;
      if (hit.until <= now()) {
        items.delete(key);
        return null;
      }
      return hit.id;
    },
    set(key: string, id: string): void {
      const t = now();
      if (items.size > 10_000) for (const [k, v] of items) if (v.until <= t) items.delete(k);
      items.set(key, { id, until: t + ttlMs });
    },
  };
}
export type PreparedCache = ReturnType<typeof createPreparedCache>;

/** Подпись виджета-ссылки в сторис (до 48 символов). Кот не рассказчик: без «спроси кота». */
export const WIDGET_NAME = 'Оторвать свой листок';

/** Один рендер на reading внутри процесса: двойной тап не рисует картинку дважды. */
const inflight = new Map<string, Promise<string>>();

async function renderAndStore(
  deps: ShareDeps,
  row: ReadingRow,
  model: ShareCardModel,
): Promise<string> {
  // Параллельный запрос мог дорисовать, пока этот читал reading: его ключ уже в БД, а в
  // `inflight` его промиса уже нет. Перечитываем ключ, чтобы не рисовать второй раз.
  const [fresh] = await deps.db
    .select({ key: readings.shareImageKey })
    .from(readings)
    .where(eq(readings.id, row.id));
  if (fresh?.key && fresh.key !== row.shareImageKey && (await deps.storage.has(fresh.key))) {
    return fresh.key;
  }
  const render = deps.render ?? renderShareCard;
  const { png, ms } = await (deps.renderSlots ?? defaultRenderSlots).run(() => render(model));
  deps.logger?.info(
    { readingId: row.id, kind: row.kind, ms, bytes: png.length },
    'share card rendered',
  );
  const key = randomKey(row.id, 'png');
  await deps.storage.put(key, png, 'image/png');
  // Ключ в БД ставим, только если его ещё нет (или он указывает на потерянный файл).
  const [saved] = await deps.db
    .update(readings)
    .set({ shareImageKey: key })
    .where(
      and(
        eq(readings.id, row.id),
        row.shareImageKey
          ? eq(readings.shareImageKey, row.shareImageKey)
          : isNull(readings.shareImageKey),
      ),
    )
    .returning({ key: readings.shareImageKey });
  if (saved?.key) return saved.key;
  // Параллельный запрос (другой процесс) успел раньше: отдаём его картинку.
  const [current] = await deps.db
    .select({ key: readings.shareImageKey })
    .from(readings)
    .where(eq(readings.id, row.id));
  return current?.key ?? key;
}

export interface ShareCardResult {
  key: string;
  model: ShareCardModel;
}

/**
 * Картинка reading: из кэша (`readings.share_image_key`) или новый рендер. Чужой reading 404
 * (как несуществующий), не готовый 409. Если файл пропал из хранилища (папка без volume после
 * деплоя), рисуем заново.
 */
export async function getShareCard(
  deps: ShareDeps,
  user: User,
  readingId: string,
): Promise<ShareCardResult> {
  const row = await getOwnReading(deps.db, user.id, readingId);
  if (row.status !== 'done' || row.output === null) {
    throw new AppError('conflict', 'Расклад ещё не готов', 409);
  }
  const names = row.pairId ? await pairDisplayNames(deps.db, row.pairId) : undefined;
  const model = buildShareModel(
    { kind: row.kind, input: row.input, output: row.output },
    {
      link: displayLink(deps.miniAppLink),
      date: localDate(user.tz, row.createdAt),
      ...(names ? { names } : {}),
    },
  );
  if (!model) throw new AppError('conflict', 'Этим раскладом пока нельзя поделиться', 409);
  if (row.shareImageKey && (await deps.storage.has(row.shareImageKey))) {
    return { key: row.shareImageKey, model };
  }
  let p = inflight.get(row.id);
  if (!p) {
    p = renderAndStore(deps, row, model).finally(() => inflight.delete(row.id));
    inflight.set(row.id, p);
  }
  return { key: await p, model };
}

/** Подпись к сторис: «карта дня · Звезда» (≤ 200 символов, лимит Telegram без Premium). */
export function storyText(label: string, title: string): string {
  return clamp(`${label} · ${title}`, 200);
}

export async function shareReading(
  deps: ShareDeps,
  user: User,
  readingId: string,
): Promise<ShareResponse> {
  deps.rateLimit?.take(user.id);
  const { key, model } = await getShareCard(deps, user, readingId);
  const text = storyText(model.label, model.title);
  const imageUrl = deps.storage.publicUrl(key);
  const link = refLink(deps.miniAppLink, user.refCode);
  const cacheKey = `${user.id}:${key}`;
  let prepared = deps.preparedCache?.get(cacheKey) ?? null;
  if (!prepared && deps.share) {
    prepared = await deps.share.prepare(user.id, {
      id: `share_${Date.now().toString(36)}`,
      title: text,
      text: model.quote ? `${text}\n«${model.quote}»` : text,
      buttonText: 'Открыть календарь',
      url: link,
      previewUrl: imageUrl,
    });
    if (prepared) deps.preparedCache?.set(cacheKey, prepared);
  }
  return {
    image_url: imageUrl,
    text,
    widget_link: { url: link, name: WIDGET_NAME },
    prepared_message_id: prepared,
  };
}
