// Единственное место, где разрешён process.env (см. CLAUDE.md, правило 6).
import { z } from 'zod';

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyToUndefined, schema.optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    PUBLIC_URL: z.string().url().default('http://localhost:3000'),
    // Прямая ссылка на Mini App (BotFather → /newapp): из неё строятся ссылки-приглашения
    // `?startapp=compat_<code>` и `?startapp=ref_<code>`.
    MINI_APP_LINK: z.string().url().default('https://t.me/ezokot_bot/app'),
    // Бот: токен обязателен в production, секрет вебхука тоже (в режиме webhook).
    BOT_MODE: z.enum(['webhook', 'polling']).default('webhook'),
    BOT_TOKEN: optional(z.string().min(1)),
    BOT_WEBHOOK_SECRET: optional(z.string().min(1)),
    DATABASE_URL: z.string().min(1),
    DATABASE_URL_TEST: optional(z.string().min(1)),
    // Номер воркера Vitest (1..N): у каждого своя схема в тестовой БД (src/test/schemas.ts).
    VITEST_POOL_ID: optional(z.coerce.number().int().positive()),
    ANTHROPIC_API_KEY: optional(z.string().min(1)),
    ADMIN_TELEGRAM_IDS: z.preprocess(
      (v) =>
        typeof v === 'string'
          ? v
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : v,
      z.array(z.coerce.number().int().positive()).default([]),
    ),
    LLM_FREE_DAILY_CAP_USD: z.coerce.number().nonnegative().default(2),
    LLM_TOTAL_DAILY_ALERT_USD: z.coerce.number().nonnegative().default(10),
    // Переопределение модели на продукт (apps/server/src/llm/products.ts); пусто = модель по умолчанию.
    LLM_MODEL_CLASSIFIER: optional(z.string().min(1)),
    LLM_MODEL_DAILY_CARD: optional(z.string().min(1)),
    LLM_MODEL_YESNO: optional(z.string().min(1)),
    LLM_MODEL_TAROT3: optional(z.string().min(1)),
    LLM_MODEL_TAROT5: optional(z.string().min(1)),
    LLM_MODEL_FOLLOWUP: optional(z.string().min(1)),
    LLM_MODEL_MATRIX_PORTRAIT: optional(z.string().min(1)),
    LLM_MODEL_MATRIX_FULL: optional(z.string().min(1)),
    LLM_MODEL_COMPAT_TEASER: optional(z.string().min(1)),
    LLM_MODEL_COMPAT_FULL: optional(z.string().min(1)),
    LLM_MODEL_HORARY: optional(z.string().min(1)),
    LLM_MODEL_NATAL_FULL: optional(z.string().min(1)),
    // Активная колода таро (docs/architecture.md 7а): в MVP только старшие арканы.
    DECK: z.preprocess(emptyToUndefined, z.enum(['majors', 'full']).default('majors')),
    STORAGE_DIR: z.string().min(1).default('./.data'),
    // Cron утренних пушей: по умолчанию on в production и off в dev/test, чтобы локальный сервер
    // с настоящим BOT_TOKEN не разослал пуши пользователям dev-базы.
    PUSH_CRON: z.preprocess(emptyToUndefined, z.enum(['on', 'off']).optional()),
    // Ежедневный отчёт админам в 10:00 МСК: как PUSH_CRON, по умолчанию on только в production.
    DAILY_REPORT_CRON: z.preprocess(emptyToUndefined, z.enum(['on', 'off']).optional()),
    DEV_AUTH_USER_ID: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.DEV_AUTH_USER_ID !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_AUTH_USER_ID'],
        message: 'нельзя задавать в production',
      });
    }
    if (env.NODE_ENV === 'production') {
      if (!env.BOT_TOKEN) {
        ctx.addIssue({ code: 'custom', path: ['BOT_TOKEN'], message: 'обязателен в production' });
      }
      if (env.BOT_MODE === 'webhook' && !env.BOT_WEBHOOK_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['BOT_WEBHOOK_SECRET'],
          message: 'обязателен в production для режима webhook',
        });
      }
      // Mini App, web_app-кнопки и вебхук Telegram работают только по https.
      if (new URL(env.PUBLIC_URL).protocol !== 'https:') {
        ctx.addIssue({ code: 'custom', path: ['PUBLIC_URL'], message: 'в production нужен https' });
      }
      if (env.BOT_MODE === 'polling') {
        ctx.addIssue({ code: 'custom', path: ['BOT_MODE'], message: 'polling только для dev' });
      }
    }
  });

export type Config = z.infer<typeof envSchema>;

/** Включён ли cron пушей (PUSH_CRON или по NODE_ENV). */
export const pushCronEnabled = (c: Pick<Config, 'PUSH_CRON' | 'NODE_ENV'>) =>
  (c.PUSH_CRON ?? (c.NODE_ENV === 'production' ? 'on' : 'off')) === 'on';

/** Включён ли ежедневный отчёт админам (DAILY_REPORT_CRON или по NODE_ENV). */
export const dailyReportCronEnabled = (c: Pick<Config, 'DAILY_REPORT_CRON' | 'NODE_ENV'>) =>
  (c.DAILY_REPORT_CRON ?? (c.NODE_ENV === 'production' ? 'on' : 'off')) === 'on';

export class ConfigError extends Error {}

export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new ConfigError(`Неверные переменные окружения:\n${lines.join('\n')}`);
  }
  return result.data;
}

/** Читает process.env; при ошибке печатает причину и завершает процесс с кодом 1. */
export function loadConfig(): Config {
  try {
    return parseConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
}
