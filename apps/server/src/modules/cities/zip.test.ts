import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { listZipEntries, zipEntryLines } from './zip';

/** Собирает zip из файлов (deflate), как его пишут обычные архиваторы, без zip64. */
function makeZip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8');
    const comp = deflateRawSync(data);
    const nameBuf = Buffer.from(name, 'utf8');
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0);
    loc.writeUInt16LE(20, 4);
    loc.writeUInt16LE(8, 8);
    loc.writeUInt32LE(comp.length, 18);
    loc.writeUInt32LE(data.length, 22);
    loc.writeUInt16LE(nameBuf.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(comp.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    locals.push(loc, nameBuf, comp);
    centrals.push(cen, nameBuf);
    offset += loc.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const dir = mkdtempSync(join(tmpdir(), 'ezokot-zip-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('zip', () => {
  it('читает строки нужного файла из архива', async () => {
    const path = join(dir, 'a.zip');
    writeFileSync(
      path,
      makeZip({ 'readme.txt': 'не то', 'cities.txt': 'Москва\tRU\nПитер\tRU\n' }),
    );
    expect((await listZipEntries(path)).map((e) => e.name)).toEqual(['readme.txt', 'cities.txt']);
    const lines: string[] = [];
    for await (const l of zipEntryLines(path, 'cities.txt')) lines.push(l);
    expect(lines).toEqual(['Москва\tRU', 'Питер\tRU']);
  });

  it('нет файла в архиве: понятная ошибка', async () => {
    const path = join(dir, 'b.zip');
    writeFileSync(path, makeZip({ 'x.txt': 'x' }));
    await expect(zipEntryLines(path, 'y.txt').next()).rejects.toThrow('нет файла y.txt');
  });
});
