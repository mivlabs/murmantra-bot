import { describe, expect, it } from 'vitest';
import { intentId } from './paidIntent';

describe('intentId', () => {
  it('у старых видов ключ прежний', () => {
    expect(intentId({ kind: 'matrix_full' })).toBe('matrix_full:-:-');
  });

  it('натальная карта: своё намерение на каждую карту', () => {
    const a = { birth_date: '1985-06-12', birth_time: '10:40', city_id: 524901 };
    const id = (natal: typeof a | (Omit<typeof a, 'birth_time'> & { birth_time: null })) =>
      intentId({ kind: 'natal_full', natal });
    expect(id(a)).toBe(id({ ...a }));
    expect(id(a)).not.toBe(id({ ...a, birth_time: '10:41' }));
    expect(id(a)).not.toBe(id({ ...a, birth_time: null }));
    expect(id(a)).not.toBe(id({ ...a, city_id: 1 }));
  });
});
