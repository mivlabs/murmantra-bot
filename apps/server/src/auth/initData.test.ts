import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InitDataError, validateInitData } from './initData';

const TOKEN = '123456:TEST-TOKEN';
const NOW = new Date('2026-10-31T12:00:00Z');
const nowSec = Math.floor(NOW.getTime() / 1000);

function sign(fields: Record<string, string>, token = TOKEN) {
  const check = Object.entries(fields)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const baseFields = (over: Record<string, string> = {}) => ({
  auth_date: String(nowSec - 60),
  query_id: 'AAH',
  user: JSON.stringify({ id: 42, first_name: 'Маша', username: 'masha', language_code: 'ru' }),
  ...over,
});

describe('validateInitData', () => {
  it('принимает валидные данные и разбирает user, start_param, auth_date', () => {
    const raw = sign(baseFields({ start_param: 'ref_ABCD2345' }));
    const r = validateInitData(raw, TOKEN, NOW);
    expect(r.user).toMatchObject({ id: 42, first_name: 'Маша', username: 'masha' });
    expect(r.startParam).toBe('ref_ABCD2345');
    expect(r.authDate).toBe(nowSec - 60);
  });

  it('start_param отсутствует → null', () => {
    expect(validateInitData(sign(baseFields()), TOKEN, NOW).startParam).toBeNull();
  });

  it('изменённое поле ломает подпись', () => {
    const raw = sign(baseFields());
    const p = new URLSearchParams(raw);
    p.set('user', JSON.stringify({ id: 43, first_name: 'Чужая' }));
    expect(() => validateInitData(p.toString(), TOKEN, NOW)).toThrow(InitDataError);
  });

  it('подпись другим токеном не проходит', () => {
    expect(() => validateInitData(sign(baseFields(), 'other:token'), TOKEN, NOW)).toThrow(
      InitDataError,
    );
  });

  it('auth_date старше 24 ч отклоняется, ровно 24 ч ещё можно', () => {
    const old = sign(baseFields({ auth_date: String(nowSec - 24 * 3600 - 1) }));
    expect(() => validateInitData(old, TOKEN, NOW)).toThrow(/устарел/);
    const edge = sign(baseFields({ auth_date: String(nowSec - 24 * 3600) }));
    expect(() => validateInitData(edge, TOKEN, NOW)).not.toThrow();
  });

  it('лишний пробел в значении ломает подпись', () => {
    const raw = sign(baseFields());
    const p = new URLSearchParams(raw);
    p.set('query_id', 'AAH ');
    expect(() => validateInitData(p.toString(), TOKEN, NOW)).toThrow(InitDataError);
    expect(() => validateInitData(` ${raw}`, TOKEN, NOW)).toThrow(InitDataError);
  });

  it('нет hash, мусорный hash, пустая строка', () => {
    const noHash = new URLSearchParams(baseFields()).toString();
    expect(() => validateInitData(noHash, TOKEN, NOW)).toThrow(InitDataError);
    expect(() => validateInitData(`${noHash}&hash=zz`, TOKEN, NOW)).toThrow(InitDataError);
    expect(() => validateInitData('', TOKEN, NOW)).toThrow(InitDataError);
  });

  it('валидная подпись, но битый user', () => {
    const raw = sign(baseFields({ user: 'not-json' }));
    expect(() => validateInitData(raw, TOKEN, NOW)).toThrow(InitDataError);
  });
});
