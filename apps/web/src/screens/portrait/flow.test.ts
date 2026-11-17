import type { Reading } from '@ezokot/contracts';
import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { resolvePortrait, toPortraitError } from './flow';

const reading = (status: Reading['status']): Reading => ({
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'matrix_portrait',
  status,
  source: 'free',
  question_id: null,
  parent_id: null,
  input: {},
  output: null,
  is_fallback: false,
  created_at: '2026-11-10T09:00:00Z',
  completed_at: null,
});

function client(existing: Reading | null) {
  return {
    listReadings: vi.fn(async () => ({ items: existing ? [existing] : [], next_cursor: null })),
    createReading: vi.fn(async () => ({ reading: reading('pending') })),
  };
}

describe('resolvePortrait', () => {
  it('сразу после онбординга создаёт без GET', async () => {
    const c = client(null);
    await resolvePortrait(c, { fresh: true, idempotencyKey: 'key-12345' });
    expect(c.listReadings).not.toHaveBeenCalled();
    expect(c.createReading).toHaveBeenCalledWith({
      kind: 'matrix_portrait',
      idempotency_key: 'key-12345',
    });
  });

  it.each(['done', 'generating', 'pending'] as const)(
    'повторный вход: существующий (%s) без новой генерации',
    async (status) => {
      const c = client(reading(status));
      const r = await resolvePortrait(c, { fresh: false, idempotencyKey: 'key-12345' });
      expect(r.status).toBe(status);
      expect(c.createReading).not.toHaveBeenCalled();
    },
  );

  it('нет портрета или упал → POST', async () => {
    for (const existing of [null, reading('failed')]) {
      const c = client(existing);
      await resolvePortrait(c, { fresh: false, idempotencyKey: 'key-12345' });
      expect(c.createReading).toHaveBeenCalledOnce();
    }
  });
});

describe('toPortraitError', () => {
  it('сеть, онбординг, сервер', () => {
    expect(toPortraitError(new ApiRequestError(0, 'network', 'x')).kind).toBe('network');
    expect(toPortraitError(new ApiRequestError(403, 'not_onboarded', 'x')).kind).toBe(
      'not_onboarded',
    );
    expect(toPortraitError(new ApiRequestError(500, 'internal', 'x')).kind).toBe('server');
  });
  it('safety с текстом отказа', () => {
    const refusal = { title: 'Т', paragraphs: ['п'], advice: 'с', quote: 'ц' };
    const e = toPortraitError(
      new ApiRequestError(422, 'safety_refused', 'нет', { refusal, crisis: false }),
    );
    expect(e).toEqual({ kind: 'safety', message: 'нет', refusal });
  });
  it('ошибка стрима', () => {
    expect(toPortraitError({ code: 'generation_failed', message: 'упало' })).toEqual({
      kind: 'server',
      message: 'упало',
    });
    expect(toPortraitError({ code: 'network', message: 'нет' }).kind).toBe('network');
    expect(toPortraitError('???').kind).toBe('server');
  });
});
