import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';

/**
 * Минимальное чтение одного файла из zip-архива без зависимостей (для дампов GeoNames).
 * Поддерживаются методы stored (0) и deflate (8), zip64 для больших размеров и смещений.
 */

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;
const U32_MAX = 0xffffffff;

interface Entry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

async function readAt(path: string, pos: number, len: number): Promise<Buffer> {
  const fh = await open(path, 'r');
  try {
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, pos);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

async function fileSize(path: string): Promise<number> {
  const fh = await open(path, 'r');
  try {
    return (await fh.stat()).size;
  } finally {
    await fh.close();
  }
}

/** Значения из zip64 extra-поля (id 0x0001) в порядке: размер, сжатый размер, смещение. */
function zip64Extra(extra: Buffer, want: { size: boolean; csize: boolean; offset: boolean }) {
  let p = 0;
  while (p + 4 <= extra.length) {
    const id = extra.readUInt16LE(p);
    const len = extra.readUInt16LE(p + 2);
    if (id === 0x0001) {
      let q = p + 4;
      const next = () => {
        const v = Number(extra.readBigUInt64LE(q));
        q += 8;
        return v;
      };
      const size = want.size ? next() : undefined;
      const csize = want.csize ? next() : undefined;
      const offset = want.offset ? next() : undefined;
      return { size, csize, offset };
    }
    p += 4 + len;
  }
  return {};
}

export async function listZipEntries(path: string): Promise<Entry[]> {
  const size = await fileSize(path);
  const tailLen = Math.min(size, 0xffff + 22 + 20);
  const tail = await readAt(path, size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('zip: не найден конец центрального каталога');
  let count = tail.readUInt16LE(eocd + 10);
  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOffset = tail.readUInt32LE(eocd + 16);
  const loc = eocd - 20;
  if (
    (cdOffset === U32_MAX || count === 0xffff) &&
    loc >= 0 &&
    tail.readUInt32LE(loc) === ZIP64_LOCATOR_SIG
  ) {
    const z64 = await readAt(path, Number(tail.readBigUInt64LE(loc + 8)), 56);
    count = Number(z64.readBigUInt64LE(32));
    cdSize = Number(z64.readBigUInt64LE(40));
    cdOffset = Number(z64.readBigUInt64LE(48));
  }
  const cd = await readAt(path, cdOffset, cdSize);
  const entries: Entry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== CEN_SIG) throw new Error('zip: битый центральный каталог');
    const method = cd.readUInt16LE(p + 10);
    let compressedSize = cd.readUInt32LE(p + 20);
    const uncompressed = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    let localOffset = cd.readUInt32LE(p + 42);
    const name = cd.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    const z = zip64Extra(extra, {
      size: uncompressed === U32_MAX,
      csize: compressedSize === U32_MAX,
      offset: localOffset === U32_MAX,
    });
    if (z.csize !== undefined) compressedSize = z.csize;
    if (z.offset !== undefined) localOffset = z.offset;
    entries.push({ name, method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Поток распакованного содержимого файла `entryName` из архива. */
export async function openZipEntry(path: string, entryName: string): Promise<Readable> {
  const entry = (await listZipEntries(path)).find((e) => e.name === entryName);
  if (!entry) throw new Error(`zip: нет файла ${entryName}`);
  const local = await readAt(path, entry.localOffset, 30);
  if (local.readUInt32LE(0) !== LOC_SIG) throw new Error('zip: битый локальный заголовок');
  const start = entry.localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  if (entry.compressedSize === 0) return Readable.from([]);
  const raw = createReadStream(path, { start, end: start + entry.compressedSize - 1 });
  if (entry.method === 0) return raw;
  if (entry.method === 8) return raw.pipe(createInflateRaw());
  throw new Error(`zip: метод сжатия ${entry.method} не поддерживается`);
}

/** Строки текстового файла из архива (UTF-8, без перевода строки). */
export async function* zipEntryLines(path: string, entryName: string): AsyncGenerator<string> {
  const rl = createInterface({ input: await openZipEntry(path, entryName), crlfDelay: Infinity });
  for await (const line of rl) yield line;
}
