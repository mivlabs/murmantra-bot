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
import { randomKey, type Storage } from '../storage/storage';
import type { User } from '../users/users';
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
}

/** Подпись виджета-ссылки в сторис (до 48 символов). Кот не рассказчик: без «спроси кота». */
export const WIDGET_NAME = 'Задать вопрос';

/** Один рендер на reading внутри процесса: двойной тап не рисует картинку дважды. */
const inflight = new Map<string, Promise<string>>();

async function renderAndStore(
  deps: ShareDeps,
  row: ReadingRow,
  model: ShareCardModel,
): Promise<string> {
  const { png, ms } = await (deps.render ?? renderShareCard)(model);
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
    { link: displayLink(deps.miniAppLink), ...(names ? { names } : {}) },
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
  const { key, model } = await getShareCard(deps, user, readingId);
  const text = storyText(model.label, model.title);
  const imageUrl = deps.storage.publicUrl(key);
  const link = refLink(deps.miniAppLink, user.refCode);
  const prepared = deps.share
    ? await deps.share.prepare(user.id, {
        id: `share_${Date.now().toString(36)}`,
        title: text,
        text: model.quote
          ? `${text}
«${model.quote}»`
          : text,
        buttonText: 'Открыть мурмантру',
        url: link,
        previewUrl: imageUrl,
      })
    : null;
  return {
    image_url: imageUrl,
    text,
    widget_link: { url: link, name: WIDGET_NAME },
    prepared_message_id: prepared,
  };
}
