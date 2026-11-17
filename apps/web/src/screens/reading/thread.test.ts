import type { Reading } from '@ezokot/contracts';
import { describe, expect, it } from 'vitest';
import { followupsLeft, followupsOf } from './thread';

const P = '00000000-0000-4000-8000-0000000000p1'.replace('p', 'a');
const r = (id: string, over: Partial<Reading> = {}): Reading => ({
  id,
  kind: 'followup',
  status: 'done',
  source: 'credit',
  question_id: null,
  parent_id: P,
  input: {},
  output: null,
  is_fallback: false,
  created_at: '2026-11-10T10:00:00Z',
  completed_at: null,
  ...over,
});

describe('followupsOf', () => {
  it('только уточнения этого расклада, старые сверху, без дублей', () => {
    const list = followupsOf(
      [
        r('3', { created_at: '2026-11-10T12:00:00Z' }),
        r('1', { created_at: '2026-11-10T10:00:00Z' }),
        r('x', { parent_id: 'other' }),
        r('y', { kind: 'tarot3', parent_id: null }),
        r('3', { created_at: '2026-11-10T12:00:00Z', status: 'done' }),
      ],
      P,
    );
    expect(list.map((x) => x.id)).toEqual(['1', '3']);
  });
});

describe('followupsLeft', () => {
  it('5 минус неупавшие, не ниже нуля', () => {
    expect(followupsLeft([])).toBe(5);
    expect(
      followupsLeft([r('1'), r('2', { status: 'failed' }), r('3', { status: 'pending' })]),
    ).toBe(3);
    expect(followupsLeft(['1', '2', '3', '4', '5', '6'].map((id) => r(id)))).toBe(0);
  });
});
