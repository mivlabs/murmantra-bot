import type { AddressForm, Me, OnboardingRequest, PatchMeRequest } from '@ezokot/contracts';
import { BIRTH_DATE_MIN } from '@ezokot/contracts';
import { randomInt } from 'node:crypto';
import { eq, getTableColumns, sql } from 'drizzle-orm';
import type { Db, Tx } from '../../db/client';
import { cities, users } from '../../db/schema';
import { AppError } from '../../errors';
import type { TgUser } from '../../auth/initData';
import { recordReferralForNewUser } from '../referrals/referrals';

export type User = typeof users.$inferSelect;

// base32 без похожих символов (нет 0/O, 1/I/L, U).
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const REF_LENGTH = 8;
const REF_ATTEMPTS = 5;

export function generateRefCode(): string {
  let out = '';
  for (let i = 0; i < REF_LENGTH; i++) out += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return out;
}

function isUniqueViolation(err: unknown, constraintPart: string): boolean {
  const e = err as { code?: string; constraint_name?: string; cause?: unknown } | null;
  if (!e) return false;
  if (e.code === '23505' && (e.constraint_name ?? '').includes(constraintPart)) return true;
  return e.cause ? isUniqueViolation(e.cause, constraintPart) : false;
}

/**
 * Находит или создаёт пользователя по Telegram ID. Профиль из Telegram обновляется при каждом
 * входе, start_param пишется только при создании (или при возвращении после /deleteme).
 * Только при настоящем создании (первый вход в бот) `ref_<code>` записывает приглашение:
 * существующая и вернувшаяся после /deleteme пользовательница реферальной награды не даёт.
 */
export async function upsertUser(
  db: Db,
  tg: TgUser,
  startParam: string | null,
  genRefCode: () => string = generateRefCode,
): Promise<User> {
  for (let attempt = 0; attempt < REF_ATTEMPTS; attempt++) {
    try {
      const [row] = await db
        .insert(users)
        .values({
          id: tg.id,
          firstName: tg.first_name,
          username: tg.username ?? null,
          languageCode: tg.language_code ?? null,
          refCode: genRefCode(),
          startParam,
        })
        .onConflictDoUpdate({
          target: users.id,
          set: {
            firstName: tg.first_name,
            username: tg.username ?? null,
            languageCode: tg.language_code ?? null,
            // Вернувшийся после /deleteme пользователь начинает с чистого листа.
            refCode: sql`case when ${users.deletedAt} is not null then excluded.ref_code else ${users.refCode} end`,
            startParam: sql`case when ${users.deletedAt} is not null then excluded.start_param else ${users.startParam} end`,
            createdAt: sql`case when ${users.deletedAt} is not null then now() else ${users.createdAt} end`,
            deletedAt: null,
          },
        })
        // xmax = 0 только у строки, которую вставили, а не обновили по конфликту.
        .returning({ ...getTableColumns(users), inserted: sql<boolean>`(xmax = 0)` });
      if (row) {
        const { inserted, ...user } = row;
        if (inserted && startParam) await recordReferralForNewUser(db, user.id, startParam);
        return user;
      }
    } catch (err) {
      if (!isUniqueViolation(err, 'ref_code')) throw err;
    }
  }
  throw new Error('не удалось сгенерировать уникальный ref_code');
}

export async function getUser(db: Db, id: number): Promise<User | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id));
  return row ?? null;
}

/** Значение из БД → форма обращения; всё незнакомое считаем «без рода». */
export function toAddress(value: string): AddressForm {
  return value === 'f' || value === 'm' ? value : 'neutral';
}

export function toMe(u: User): Me {
  return {
    id: u.id,
    first_name: u.firstName,
    username: u.username,
    display_name: u.displayName,
    birth_date: u.birthDate,
    city_id: u.cityId,
    tz: u.tz,
    ref_code: u.refCode,
    push_enabled: u.pushEnabled,
    push_hour: u.pushHour,
    address: toAddress(u.address),
    onboarded: u.onboardedAt !== null,
    is_admin: u.isAdmin,
  };
}

const bad = (message: string) => new AppError('validation_error', message, 400);

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Максимальная допустимая дата рождения: сегодня минус 10 лет (по UTC). */
export function maxBirthDate(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

export function validateBirthDate(s: string, now: Date): void {
  if (!isRealDate(s)) throw bad('Такой даты не существует, проверь число и месяц');
  if (s < BIRTH_DATE_MIN) throw bad('Дата рождения не раньше 1930 года');
  if (s > maxBirthDate(now)) throw bad('Дата рождения выглядит неправдоподобно, проверь год');
}

/**
 * Онбординг в транзакции: блокирует строку пользователя и сообщает, первый ли это онбординг
 * (`first`: до него `onboarded_at` был пуст). Повторный вызов меняет имя и дату, но не `first`.
 */
export async function completeOnboardingTx(
  tx: Tx,
  userId: number,
  req: OnboardingRequest,
  now: Date = new Date(),
): Promise<{ user: User; first: boolean }> {
  validateBirthDate(req.birth_date, now);
  const [before] = await tx
    .select({ onboardedAt: users.onboardedAt })
    .from(users)
    .where(eq(users.id, userId))
    .for('update');
  if (!before) throw new AppError('not_found', 'Пользователь не найден', 404);
  const [row] = await tx
    .update(users)
    .set({
      displayName: req.display_name,
      birthDate: req.birth_date,
      ...(req.address ? { address: req.address } : {}),
      onboardedAt: sql`coalesce(${users.onboardedAt}, now())`,
    })
    .where(eq(users.id, userId))
    .returning();
  if (!row) throw new AppError('not_found', 'Пользователь не найден', 404);
  return { user: row, first: before.onboardedAt === null };
}

/** Онбординг без побочных эффектов (рефералка, пары): для тестов и простых вызовов. */
export async function completeOnboarding(
  db: Db,
  userId: number,
  req: OnboardingRequest,
  now: Date = new Date(),
): Promise<User> {
  return db.transaction(async (tx) => (await completeOnboardingTx(tx, userId, req, now)).user);
}

const IANA_ZONES = new Set<string>([...Intl.supportedValuesOf('timeZone'), 'UTC']);

/** Таймзона, которую понимает Intl (в т. ч. алиасы вроде Europe/Kyiv, которых нет в списке ICU). */
function isUsableZone(tz: string): boolean {
  if (IANA_ZONES.has(tz)) return true;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export async function patchUser(db: Db, userId: number, req: PatchMeRequest): Promise<User> {
  const set: Partial<typeof users.$inferInsert> = {};
  if (req.tz !== undefined) {
    if (!IANA_ZONES.has(req.tz)) throw bad('Неизвестный часовой пояс');
    set.tz = req.tz;
  }
  if (req.city_id !== undefined) {
    const [city] = await db
      .select({ id: cities.id, tz: cities.tz })
      .from(cities)
      .where(eq(cities.id, req.city_id));
    if (!city) throw bad('Такого города нет в списке');
    set.cityId = req.city_id;
    // Таймзона по городу, если в том же запросе её не задали явно (сутки лимитов, пуши).
    if (req.tz === undefined && isUsableZone(city.tz)) set.tz = city.tz;
  }
  if (req.push_enabled !== undefined) {
    set.pushEnabled = req.push_enabled;
    // Сама включила пуши: снимаем отметку о блокировке бота (иначе выбор пушей её пропустит).
    // Если бот всё ещё заблокирован, первый же 403 снова выключит пуши.
    if (req.push_enabled) set.blockedAt = null;
  }
  if (req.push_hour !== undefined) set.pushHour = req.push_hour;
  if (req.address !== undefined) set.address = req.address;

  if (Object.keys(set).length === 0) {
    const current = await getUser(db, userId);
    if (!current) throw new AppError('not_found', 'Пользователь не найден', 404);
    return current;
  }
  const [row] = await db.update(users).set(set).where(eq(users.id, userId)).returning();
  if (!row) throw new AppError('not_found', 'Пользователь не найден', 404);
  return row;
}
