import { describe, expect, it } from 'vitest';
import { DAILY_PATH } from '../screens/paths';
import { pairPath, pairTitle, startAction } from './compat';

const ID = '0b9e3f7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('startAction', () => {
  it('готовая пара по ссылке ведёт на экран пары', () => {
    expect(startAction({ kind: 'compat', status: 'paired', pair_id: ID }, `compat_X`)).toEqual({
      path: pairPath(ID),
    });
  });
  it('своя, использованная и неизвестная ссылка: только тост', () => {
    for (const status of ['own', 'used', 'not_found'] as const) {
      const a = startAction({ kind: 'compat', status, pair_id: null }, 'compat_X');
      expect(a?.path).toBeUndefined();
      expect(a?.toast).toBeTruthy();
    }
  });
  it('pending ничего не делает: пара появится после онбординга', () => {
    expect(
      startAction({ kind: 'compat', status: 'pending', pair_id: null }, 'compat_X'),
    ).toBeNull();
  });
  it('pair_<id> из сообщения бота открывает пару, мусор игнорируется', () => {
    expect(startAction(undefined, `pair_${ID}`)).toEqual({ path: pairPath(ID) });
    expect(startAction(undefined, 'pair_../../x')).toBeNull();
    expect(startAction(undefined, 'ref_ABCDEFGH')).toBeNull();
    expect(startAction(undefined, null)).toBeNull();
  });
});

describe('startAction: утренний пуш', () => {
  it('push_<yyyymmdd> открывает карту дня и отдаёт дату для push_opened', () => {
    expect(startAction(undefined, 'push_20261110')).toEqual({
      path: DAILY_PATH,
      pushDate: '20261110',
    });
  });
  it('кривой push_ игнорируется', () => {
    expect(startAction(undefined, 'push_2026')).toBeNull();
    expect(startAction(undefined, 'push_20261110x')).toBeNull();
  });
});

describe('тексты', () => {
  it('заголовок пары', () => {
    expect(pairTitle('Катя')).toBe('ты и катя');
    expect(pairTitle(null)).toBe('вы двое');
    expect(pairTitle('  ')).toBe('вы двое');
  });
});
