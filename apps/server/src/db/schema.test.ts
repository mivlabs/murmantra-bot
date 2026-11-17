import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { setupTestDb } from '../test/db';

const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

const EXPECTED_TABLES = [
  'cities',
  'compat_invites',
  'compat_pairs',
  'credit_ledger',
  'daily_cards',
  'events',
  'llm_spend_daily',
  'orders',
  'payments',
  'questions',
  'readings',
  'referrals',
  'users',
];

const insertUser = () =>
  t.db.execute(sql`insert into users (id, first_name, ref_code) values (1, 'a', 'r1')`);

describe('миграция', () => {
  it('создаёт все таблицы из data-model.md и расширения', async () => {
    const tables = await t.db.execute<{ tablename: string }>(
      sql`select tablename from pg_tables where schemaname = ${t.schema} order by 1`,
    );
    expect(tables.map((r) => r.tablename)).toEqual(EXPECTED_TABLES);
    const ext = await t.db.execute<{ extname: string }>(
      sql`select extname from pg_extension where extname in ('pg_trgm','pgcrypto')`,
    );
    expect(ext.length).toBe(2);
  });

  it('частичный уникальный индекс: один matrix_portrait на пользователя', async () => {
    await insertUser();
    const insert = (kind: string) =>
      t.db.execute(
        sql`insert into readings (user_id, kind, source, status, input) values (1, ${kind}::reading_kind, 'free', 'done', '{}')`,
      );
    await insert('matrix_portrait');
    await expect(insert('matrix_portrait')).rejects.toThrow();
    // другие виды повторяются свободно
    await insert('yesno');
    await insert('yesno');
  });

  it('unique (user_id, idempotency_key) не пускает дубль', async () => {
    await insertUser();
    const insert = () =>
      t.db.execute(
        sql`insert into readings (user_id, kind, source, status, input, idempotency_key) values (1, 'yesno', 'free', 'pending', '{}', 'k1')`,
      );
    await insert();
    await expect(insert()).rejects.toThrow();
  });

  it('reset очищает таблицы между тестами', async () => {
    const rows = await t.db.execute<{ n: number }>(sql`select count(*)::int as n from users`);
    expect(rows[0]?.n).toBe(0);
  });
});
