/**
 * `pnpm -F server cities:import`: справочник городов из GeoNames (CC BY 4.0).
 *
 * 1. Скачивает `cities15000.zip`, `alternateNamesV2.zip` (~180 МБ) и `admin1CodesASCII.txt`
 *    с download.geonames.org в кэш (по умолчанию `<tmp>/ezokot-geonames`, повторно не качает).
 *    Ключи не нужны.
 * 2. Отбирает СНГ + столицы мира + города больше 500 тыс., берёт русские названия, алиасы и
 *    регион (admin1, по-русски из alternateNames).
 * 3. Пишет `src/db/seed/cities.json.gz` (файл коммитится).
 * 4. Загружает сид в БД из `DATABASE_URL` (тот же загрузчик зовёт `db:migrate` на деплое).
 *
 * Флаги: `--dir <папка>` (уже скачанные .zip или распакованные .txt, `admin1CodesASCII.txt`), `--seed-only` (без GeoNames,
 * только загрузить текущий сид в БД), `--no-db` (только собрать сид).
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { loadConfig } from '../src/config';
import { createDb } from '../src/db/client';
import { citiesSeedPath, loadCitiesSeed, readCitiesSeed } from '../src/modules/cities/cities';
import {
  admin1Ids,
  buildSeed,
  encodeSeed,
  isSelected,
  parseAdmin1Line,
  parseAltNameLine,
  parseCityLine,
  type GeoAdmin1,
  type GeoAltName,
  type GeoCity,
} from '../src/modules/cities/geonames';
import { zipEntryLines } from '../src/modules/cities/zip';

const BASE = 'https://download.geonames.org/export/dump';
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

/**
 * Скачивание потоком прямо на диск (alternateNamesV2.zip ~170 МБ в память не кладём). Пишем во
 * временный `.part` и переименовываем в конце: оборванная загрузка не оставит битый файл в кэше.
 */
async function download(url: string, to: string): Promise<void> {
  console.log(`Скачиваю ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`GeoNames ответил ${res.status} на ${url}`);
  const part = `${to}.part`;
  try {
    await pipeline(
      Readable.fromWeb(res.body as unknown as WebReadableStream<Uint8Array>),
      createWriteStream(part),
    );
    await rename(part, to);
  } catch (err) {
    await rm(part, { force: true });
    throw err;
  }
}

/**
 * Строки файла `<name>.txt` из папки: распакованный .txt или .zip рядом (скачивается при нужде).
 * `plain`: на GeoNames файл лежит без архива, качаем сам .txt.
 */
async function* lines(
  dir: string,
  name: string,
  canDownload: boolean,
  plain = false,
): AsyncGenerator<string> {
  const txt = join(dir, `${name}.txt`);
  if (!existsSync(txt) && plain) {
    if (!canDownload) throw new Error(`Нет ${txt}`);
    await download(`${BASE}/${name}.txt`, txt);
  }
  if (existsSync(txt)) {
    yield* createInterface({ input: createReadStream(txt), crlfDelay: Infinity });
    return;
  }
  const zip = join(dir, `${name}.zip`);
  if (!existsSync(zip)) {
    if (!canDownload) throw new Error(`Нет ни ${txt}, ни ${zip}`);
    await download(`${BASE}/${name}.zip`, zip);
  }
  yield* zipEntryLines(zip, `${name}.txt`);
}

async function buildFromGeoNames(dir: string, canDownload: boolean) {
  const selected: GeoCity[] = [];
  for await (const line of lines(dir, 'cities15000', canDownload)) {
    const c = parseCityLine(line);
    if (c && isSelected(c)) selected.push(c);
  }
  const ids = new Set(selected.map((c) => c.id));
  console.log(`Городов отобрано: ${selected.length}`);

  const admin1 = new Map<string, GeoAdmin1>();
  for await (const line of lines(dir, 'admin1CodesASCII', canDownload, true)) {
    const a = parseAdmin1Line(line);
    if (a) admin1.set(a.key, a);
  }
  for (const id of admin1Ids(admin1.values())) ids.add(id);

  const alt = new Map<number, GeoAltName[]>();
  for await (const line of lines(dir, 'alternateNamesV2', canDownload)) {
    const a = parseAltNameLine(line);
    if (!a || !ids.has(a.geonameId)) continue;
    const list = alt.get(a.geonameId) ?? [];
    list.push(a);
    alt.set(a.geonameId, list);
  }
  const rows = buildSeed(selected, alt, admin1);
  const noRu = rows.filter((r) => !alt.has(r.id)).length;
  console.log(`Сид: ${rows.length} городов, без русского названия: ${noRu}`);
  writeFileSync(citiesSeedPath, encodeSeed(rows));
  console.log(`Записан ${citiesSeedPath}`);
}

async function main() {
  if (!flag('--seed-only')) {
    const dir = option('--dir') ?? join(tmpdir(), 'ezokot-geonames');
    mkdirSync(dir, { recursive: true });
    await buildFromGeoNames(dir, option('--dir') === undefined);
  }
  if (flag('--no-db')) return;
  const config = loadConfig();
  const { db, close } = createDb(config.DATABASE_URL);
  try {
    const res = await loadCitiesSeed(db, await readCitiesSeed());
    console.log(
      `БД: загружено ${res.upserted}, перенесено пользователей ${res.remapped}, удалено устаревших ${res.deleted}` +
        (res.kept.length > 0 ? `, оставлены (на них ссылаются): ${res.kept.join(', ')}` : ''),
    );
  } finally {
    await close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
