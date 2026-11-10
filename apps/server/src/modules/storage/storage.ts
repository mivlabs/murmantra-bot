import { randomBytes } from 'node:crypto';
import { access, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * Хранилище публичных файлов (картинки для сторис). Сейчас локальная ФС (`STORAGE_DIR`), позже
 * можно подставить объектное хранилище с тем же интерфейсом.
 */
export interface Storage {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>;
  /** null: такого ключа нет. */
  get(key: string): Promise<Uint8Array | null>;
  has(key: string): Promise<boolean>;
  /** Удаляет файл; несуществующий ключ не ошибка. */
  delete(key: string): Promise<void>;
  /** Абсолютная публичная ссылка на файл. */
  publicUrl(key: string): string;
}

/** Ключ: латиница, цифры, `-`, `_`, одна точка перед расширением. Без слэшей и `..`. */
const KEY_RE = /^[A-Za-z0-9_-]{8,128}\.(png|jpg)$/;

export function isValidKey(key: string): boolean {
  return KEY_RE.test(key);
}

/** Неугадываемый ключ `<prefix>-<random>.<ext>` (random: 16 байт, base64url). */
export function randomKey(prefix: string, ext: 'png' | 'jpg'): string {
  return `${prefix}-${randomBytes(16).toString('base64url')}.${ext}`;
}

/**
 * Файлы в папке `dir`, публичный адрес `<publicBase>/share/<key>` (раздаёт `GET /share/:key`).
 * Запись через временный файл и rename: читатель не увидит недописанную картинку.
 */
export function localStorage(dir: string, publicBase: string): Storage {
  const root = resolve(dir, 'share');
  const base = publicBase.replace(/\/+$/, '');
  const pathOf = (key: string) => {
    if (!isValidKey(key)) throw new Error('storage: invalid key');
    return join(root, key);
  };
  return {
    async put(key, data) {
      const path = pathOf(key);
      await mkdir(root, { recursive: true });
      const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(tmp, data);
      await rename(tmp, path);
    },
    async get(key) {
      if (!isValidKey(key)) return null;
      try {
        return await readFile(join(root, key));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    async has(key) {
      if (!isValidKey(key)) return false;
      try {
        await access(join(root, key));
        return true;
      } catch {
        return false;
      }
    },
    async delete(key) {
      if (!isValidKey(key)) return;
      try {
        await unlink(join(root, key));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    },
    publicUrl(key) {
      pathOf(key);
      return `${base}/share/${key}`;
    },
  };
}

/** Хранилище в памяти для тестов. */
export function memoryStorage(publicBase = 'https://test.local'): Storage & {
  files: Map<string, Uint8Array>;
} {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    async put(key, data) {
      if (!isValidKey(key)) throw new Error('storage: invalid key');
      files.set(key, data);
    },
    async get(key) {
      return files.get(key) ?? null;
    },
    async has(key) {
      return files.has(key);
    },
    async delete(key) {
      files.delete(key);
    },
    publicUrl(key) {
      return `${publicBase}/share/${key}`;
    },
  };
}
