import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { localStorage } from './storage';

const dir = mkdtempSync(join(tmpdir(), 'ezokot-storage-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('localStorage', () => {
  it('put, get, delete; удаление отсутствующего и кривого ключа не ошибка', async () => {
    const s = localStorage(dir, 'https://x.test/');
    const key = 'reading-abcdefgh.png';
    await s.put(key, new Uint8Array([1, 2, 3]), 'image/png');
    expect(await s.has(key)).toBe(true);
    expect(s.publicUrl(key)).toBe('https://x.test/share/reading-abcdefgh.png');
    await s.delete(key);
    expect(await s.has(key)).toBe(false);
    expect(await s.get(key)).toBeNull();
    await expect(s.delete(key)).resolves.toBeUndefined();
    await expect(s.delete('../../etc/passwd')).resolves.toBeUndefined();
  });
});
