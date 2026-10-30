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
    // Бот и LLM подключаются в срезах 04 и 08, там они станут обязательными в production.
    BOT_TOKEN: optional(z.string().min(1)),
    BOT_WEBHOOK_SECRET: optional(z.string().min(1)),
    DATABASE_URL: z.string().min(1),
    DATABASE_URL_TEST: optional(z.string().min(1)),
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
    STORAGE_DIR: z.string().min(1).default('./.data'),
    DEV_AUTH_USER_ID: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().optional(),
    ),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.DEV_AUTH_USER_ID !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_AUTH_USER_ID'],
        message: 'нельзя задавать в production',
      });
    }
  });

export type Config = z.infer<typeof envSchema>;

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
