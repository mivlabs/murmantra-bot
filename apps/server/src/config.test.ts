import { describe, expect, it } from 'vitest';
import { ConfigError, parseConfig, pushCronEnabled } from './config';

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

  it('BOT_MODE по умолчанию webhook, polling разрешён в development', () => {
    expect(parseConfig(base).BOT_MODE).toBe('webhook');
    expect(parseConfig({ ...base, BOT_MODE: 'polling' }).BOT_MODE).toBe('polling');
  });

  it('в production требует BOT_TOKEN и BOT_WEBHOOK_SECRET', () => {
    const prod = { ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://ezokot.example.com' };
    expect(() => parseConfig(prod)).toThrow(/BOT_TOKEN/);
    expect(() => parseConfig({ ...prod, BOT_TOKEN: 't' })).toThrow(/BOT_WEBHOOK_SECRET/);
    expect(parseConfig({ ...prod, BOT_TOKEN: 't', BOT_WEBHOOK_SECRET: 's' }).BOT_TOKEN).toBe('t');
  });

  it('в production polling запрещён', () => {
    expect(() =>
      parseConfig({ ...base, NODE_ENV: 'production', BOT_TOKEN: 't', BOT_MODE: 'polling' }),
    ).toThrow(/BOT_MODE/);
  });

  it('в production PUBLIC_URL только https (в том числе по умолчанию http://localhost)', () => {
    const prod = { ...base, NODE_ENV: 'production', BOT_TOKEN: 't', BOT_WEBHOOK_SECRET: 's' };
    expect(() => parseConfig(prod)).toThrow(/PUBLIC_URL: в production нужен https/);
    expect(() => parseConfig({ ...prod, PUBLIC_URL: 'http://ezokot.example.com' })).toThrow(
      /PUBLIC_URL/,
    );
    expect(parseConfig({ ...prod, PUBLIC_URL: 'https://ezokot.example.com' }).PUBLIC_URL).toBe(
      'https://ezokot.example.com',
    );
  });

  it('в development PUBLIC_URL может быть http', () => {
    expect(parseConfig({ ...base, PUBLIC_URL: 'http://localhost:3000' }).PUBLIC_URL).toBe(
      'http://localhost:3000',
    );
  });
});

describe('pushCronEnabled', () => {
  it('по умолчанию on только в production, PUSH_CRON переопределяет', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      BOT_TOKEN: 't',
      BOT_WEBHOOK_SECRET: 's',
      PUBLIC_URL: 'https://ezokot.example.com',
    };
    expect(pushCronEnabled(parseConfig(base))).toBe(false);
    expect(pushCronEnabled(parseConfig({ ...base, PUSH_CRON: '' }))).toBe(false);
    expect(pushCronEnabled(parseConfig(prod))).toBe(true);
    expect(pushCronEnabled(parseConfig({ ...prod, PUSH_CRON: 'off' }))).toBe(false);
    expect(pushCronEnabled(parseConfig({ ...base, PUSH_CRON: 'on' }))).toBe(true);
    expect(() => parseConfig({ ...base, PUSH_CRON: 'yes' })).toThrow(/PUSH_CRON/);
  });
});
