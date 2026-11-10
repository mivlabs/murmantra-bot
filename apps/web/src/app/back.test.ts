import { describe, expect, it, vi } from 'vitest';
import { pushBackHandler, runBackHandler } from './back';

describe('стек «Назад»', () => {
  it('пустой стек → false (назад по истории)', () => expect(runBackHandler()).toBe(false));
  it('вызывает верхний обработчик, снятый больше не зовётся', () => {
    const sheet = vi.fn();
    const dialog = vi.fn();
    const offSheet = pushBackHandler(sheet);
    const offDialog = pushBackHandler(dialog);
    expect(runBackHandler()).toBe(true);
    expect(dialog).toHaveBeenCalledOnce();
    expect(sheet).not.toHaveBeenCalled();
    offDialog();
    runBackHandler();
    expect(sheet).toHaveBeenCalledOnce();
    offSheet();
    expect(runBackHandler()).toBe(false);
  });
});
