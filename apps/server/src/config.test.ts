import { describe, expect, it } from 'vitest';
import { ConfigError, parseConfig } from './config';

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

describe('parseConfig', () => {
  it('применяет значения по умолчанию', () => {
    const c = parseConfig(base);
    expect(c.NODE_ENV).toBe('development');
    expect(c.PORT).toBe(3000);
    expect(c.LLM_FREE_DAILY_CAP_USD).toBe(2);
    expect(c.ADMIN_TELEGRAM_IDS).toEqual([]);
  });

  it('парсит список админов и пустые строки как «не задано»', () => {
    const c = parseConfig({
      ...base,
      ADMIN_TELEGRAM_IDS: '1, 2',
      BOT_TOKEN: '',
      DEV_AUTH_USER_ID: '',
    });
    expect(c.ADMIN_TELEGRAM_IDS).toEqual([1, 2]);
    expect(c.BOT_TOKEN).toBeUndefined();
    expect(c.DEV_AUTH_USER_ID).toBeUndefined();
  });

  it('падает без DATABASE_URL и называет переменную', () => {
    expect(() => parseConfig({})).toThrow(ConfigError);
    expect(() => parseConfig({})).toThrow(/DATABASE_URL/);
  });

  it('падает, если DEV_AUTH_USER_ID задан в production', () => {
    expect(() =>
      parseConfig({ ...base, NODE_ENV: 'production', DEV_AUTH_USER_ID: '42' }),
    ).toThrow(/DEV_AUTH_USER_ID/);
  });

  it('разрешает DEV_AUTH_USER_ID в development', () => {
    expect(parseConfig({ ...base, DEV_AUTH_USER_ID: '42' }).DEV_AUTH_USER_ID).toBe(42);
  });
});
