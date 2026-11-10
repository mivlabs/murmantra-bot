import { isOnSale, type DeckKind, type Rng, type SkuId } from '@ezokot/core';
import type { Db } from './db/client';
import { UnconfiguredLlmClient } from './llm/client';
import type { ModelOverrides } from './llm/products';
import type { AlertOptions } from './llm/spend';
import type { LlmClient } from './llm/types';
import type { Logger } from './logger';
import { EVENTS_RATE } from './modules/analytics/events';
import type { PaymentsApi } from './modules/payments/api';
import { notifyPairFullOpened } from './modules/compat/notify';
import { DEFAULT_MINI_APP_LINK } from './modules/notify/links';
import { logOnlyMessenger, type ShareApi, type UserMessenger } from './modules/notify/messenger';
import { createOrder } from './modules/payments/payments';
import { ReadingBus } from './modules/readings/bus';
import { createRunner, type Runner } from './modules/readings/runner';
import { createRateLimiter, SHARE_RATE, type RateLimiter } from './modules/share/limits';
import { createPreparedCache, type PreparedCache } from './modules/share/share';
import { memoryStorage, type Storage } from './modules/storage/storage';

/** Зависимости генерации, общие для роутов, runner и cron. */
export interface AppServices {
  llm: LlmClient;
  bus: ReadingBus;
  runner: Runner;
  notify: (text: string) => Promise<number>;
  overrides: ModelOverrides;
  alert?: AlertOptions;
  deck: DeckKind;
  rng?: Rng;
  /** Bot API для инвойсов и возвратов; без бота `POST /orders` отвечает 503. */
  payments?: PaymentsApi;
  /** Ссылка на оплату в ответе 402: создаёт order и инвойс, при сбое null. */
  invoiceUrl?: (userId: number, sku: SkuId) => Promise<string | null>;
  /** Часы для создания reading (момент хорарной карты, сутки лимитов). Тесты подменяют. */
  now?: () => Date;
  /** Сообщения пользовательницам от бота; без бота только лог. */
  messenger: UserMessenger;
  /** `MINI_APP_LINK`: база ссылок-приглашений. */
  miniAppLink: string;
  /** Prepared-сообщения для `shareMessage`; без бота клиент шарит обычной ссылкой. */
  share?: ShareApi;
  /** Картинки для сторис (`STORAGE_DIR`); без явного хранилища в памяти процесса. */
  storage: Storage;
  /** `POST /api/share`: лимит на пользовательницу и кэш prepared-сообщений (в памяти процесса). */
  shareRateLimit: RateLimiter;
  preparedCache: PreparedCache;
  /** `POST /api/events`: лимит событий на пользовательницу (в памяти процесса). */
  eventsRateLimit: RateLimiter;
}

export interface ServicesOptions {
  db: Db;
  logger: Logger;
  llm?: LlmClient;
  /** Сообщение админам (notifyAdmins через бота). Без бота: только лог, 0 доставок. */
  notify?: (text: string) => Promise<number>;
  freeCapUsd?: number;
  /** LLM_TOTAL_DAILY_ALERT_USD; 0 или не задан: без алерта. */
  alertUsd?: number;
  overrides?: ModelOverrides;
  deck?: DeckKind;
  rng?: Rng;
  payments?: PaymentsApi;
  /** По умолчанию строится из `payments` через createOrder. */
  invoiceUrl?: (userId: number, sku: SkuId) => Promise<string | null>;
  now?: () => Date;
  messenger?: UserMessenger;
  miniAppLink?: string;
  share?: ShareApi;
  storage?: Storage;
}

export function createServices(opts: ServicesOptions): AppServices {
  const llm = opts.llm ?? new UnconfiguredLlmClient();
  const bus = new ReadingBus();
  const notify =
    opts.notify ??
    (async (text: string) => {
      opts.logger.warn({ len: text.length }, 'admin notify skipped: bot not configured');
      return 0;
    });
  const alert: AlertOptions | undefined =
    opts.alertUsd && opts.alertUsd > 0 ? { thresholdUsd: opts.alertUsd, notify } : undefined;
  const overrides = opts.overrides ?? {};
  const messenger = opts.messenger ?? logOnlyMessenger(opts.logger);
  const runner = createRunner({
    db: opts.db,
    llm,
    bus,
    logger: opts.logger,
    overrides,
    freeCapUsd: opts.freeCapUsd ?? 2,
    notify,
    ...(alert ? { alert } : {}),
    onDone: (row) => notifyPairFullOpened({ db: opts.db, messenger }, row),
  });
  const payments = opts.payments;
  const invoiceUrl =
    opts.invoiceUrl ??
    (payments
      ? async (userId: number, sku: SkuId) => {
          // SKU не в продаже: order не создаём, клиент получит invoice_url: null.
          if (!isOnSale(sku)) return null;
          try {
            return (await createOrder({ db: opts.db, api: payments }, userId, sku)).invoiceUrl;
          } catch (err) {
            // 402 всё равно уйдёт, клиент сможет создать order через POST /orders.
            opts.logger.warn(
              { userId, sku, err: err instanceof Error ? err.name : 'unknown' },
              'invoice link for 402 failed',
            );
            return null;
          }
        }
      : undefined);
  return {
    llm,
    bus,
    runner,
    notify,
    overrides,
    messenger,
    miniAppLink: opts.miniAppLink ?? DEFAULT_MINI_APP_LINK,
    storage: opts.storage ?? memoryStorage(),
    shareRateLimit: createRateLimiter(SHARE_RATE),
    preparedCache: createPreparedCache(),
    eventsRateLimit: createRateLimiter(EVENTS_RATE),
    ...(opts.share ? { share: opts.share } : {}),
    deck: opts.deck ?? 'majors',
    ...(alert ? { alert } : {}),
    ...(opts.rng ? { rng: opts.rng } : {}),
    ...(payments ? { payments } : {}),
    ...(invoiceUrl ? { invoiceUrl } : {}),
    ...(opts.now ? { now: opts.now } : {}),
  };
}
