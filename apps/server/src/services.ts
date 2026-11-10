import type { DeckKind, Rng, SkuId } from '@ezokot/core';
import type { Db } from './db/client';
import { UnconfiguredLlmClient } from './llm/client';
import type { ModelOverrides } from './llm/products';
import type { AlertOptions } from './llm/spend';
import type { LlmClient } from './llm/types';
import type { Logger } from './logger';
import { ReadingBus } from './modules/readings/bus';
import { createRunner, type Runner } from './modules/readings/runner';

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
  invoiceUrl?: (userId: number, sku: SkuId) => Promise<string | null>;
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
  invoiceUrl?: (userId: number, sku: SkuId) => Promise<string | null>;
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
  const runner = createRunner({
    db: opts.db,
    llm,
    bus,
    logger: opts.logger,
    overrides,
    freeCapUsd: opts.freeCapUsd ?? 2,
    notify,
    ...(alert ? { alert } : {}),
  });
  return {
    llm,
    bus,
    runner,
    notify,
    overrides,
    deck: opts.deck ?? 'majors',
    ...(alert ? { alert } : {}),
    ...(opts.rng ? { rng: opts.rng } : {}),
    ...(opts.invoiceUrl ? { invoiceUrl: opts.invoiceUrl } : {}),
  };
}
