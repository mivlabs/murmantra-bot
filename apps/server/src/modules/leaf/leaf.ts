import type {
  Leaf,
  LeafQuestion,
  LeafResponse,
  LeavesQuery,
  LeavesResponse,
} from '@ezokot/contracts';
import { buildAlmanac, shiftIsoDate } from '@ezokot/core';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { dailyCards, questions, readings } from '../../db/schema';
import { leafStreak, toReadingView, type ReadingRow } from '../readings/readings';
import { localDate } from '../readings/time';
import type { User } from '../users/users';

/**
 * Листок отрывного календаря: день пользовательницы целиком. Календарь и небо считает
 * `core/almanac`, отсюда только её карта дня и вопросы за эти локальные сутки.
 */

/** Виды, которые попадают в «Вопросы дня» (то, о чём она спрашивала). */
const QUESTION_KINDS = ['yesno', 'tarot3', 'tarot5', 'horary'] as const;

const YESNO_ANSWER: Readonly<Record<string, string>> = {
  yes: 'да',
  no: 'нет',
  maybe: 'может быть',
};
const HORARY_ANSWER: Readonly<Record<string, string>> = {
  yes: 'скорее да',
  no: 'скорее нет',
  unclear: 'пока рано',
};

/** Короткий итог ответа для строки листка. Вердикты считал код при создании reading. */
export function leafAnswer(r: Pick<ReadingRow, 'kind' | 'output'>): string {
  const verdict = (r.output as { verdict?: unknown } | null)?.verdict;
  const v = typeof verdict === 'string' ? verdict : '';
  if (r.kind === 'yesno') return YESNO_ANSWER[v] ?? 'ответ';
  if (r.kind === 'horary') return HORARY_ANSWER[v] ?? 'пока рано';
  if (r.kind === 'tarot5') return 'пять карт';
  return 'три карты';
}

const localDay = (tz: string) =>
  sql<string>`(${readings.createdAt} at time zone ${tz})::date::text`;

/** Листки на заданные локальные даты (в порядке `dates`). */
async function loadLeaves(db: DbOrTx, user: User, dates: readonly string[]): Promise<Leaf[]> {
  if (dates.length === 0) return [];
  const list = [...dates];
  const day = localDay(user.tz);
  const [dailies, asked] = await Promise.all([
    db
      .select({ date: dailyCards.localDate, reading: readings })
      .from(dailyCards)
      .innerJoin(readings, eq(readings.id, dailyCards.readingId))
      .where(and(eq(dailyCards.userId, user.id), inArray(dailyCards.localDate, list))),
    db
      .select({ date: day, r: readings, question: questions.normalized })
      .from(readings)
      .leftJoin(questions, eq(questions.id, readings.questionId))
      .where(
        and(
          eq(readings.userId, user.id),
          inArray(readings.kind, [...QUESTION_KINDS]),
          eq(readings.status, 'done'),
          inArray(day, list),
        ),
      )
      .orderBy(asc(readings.createdAt)),
  ]);
  return list.map((date) => {
    const daily = dailies.find((d) => d.date === date)?.reading;
    const qs: LeafQuestion[] = asked
      .filter((a) => a.date === date)
      .map((a) => ({
        reading_id: a.r.id,
        kind: a.r.kind,
        question: a.question ?? null,
        answer: leafAnswer(a.r),
      }));
    return {
      date,
      almanac: buildAlmanac(date, { tz: user.tz }),
      // Листок оторван, когда карта дня напечатана (`done`): записи старого образца, которые
      // не доехали, `POST /leaf/tear` допечатает из колоды.
      daily: daily && daily.status === 'done' ? toReadingView(daily) : null,
      questions: qs,
    };
  });
}

/** `GET /leaf`: сегодня и вчера. Вчерашнего листка нет у тех, кто пришёл сегодня. */
export async function getLeaf(
  db: DbOrTx,
  user: User,
  now: Date = new Date(),
): Promise<LeafResponse> {
  const today = localDate(user.tz, now);
  const yesterday = shiftIsoDate(today, -1);
  const joined = localDate(user.tz, user.createdAt);
  const dates = joined < today ? [today, yesterday] : [today];
  const [[t, y], streak] = await Promise.all([
    loadLeaves(db, user, dates),
    leafStreak(db, user.id, today),
  ]);
  if (!t) throw new Error('leaf for today is missing');
  return { today: t, yesterday: y ?? null, streak };
}

/**
 * `GET /leaves`: прошлые листки, где что-то было (карта дня или вопрос), новые сверху.
 * Сегодняшний сюда не входит: он на главном экране.
 */
export async function listLeaves(
  db: DbOrTx,
  user: User,
  q: LeavesQuery,
  now: Date = new Date(),
): Promise<LeavesResponse> {
  const today = localDate(user.tz, now);
  const before = q.before && q.before < today ? q.before : today;
  const kinds = sql.join(
    QUESTION_KINDS.map((k) => sql`${k}`),
    sql`, `,
  );
  const rows = await db.execute<{ d: string }>(sql`
    select d::text as d from (
      select ${dailyCards.localDate} as d from ${dailyCards} where ${dailyCards.userId} = ${user.id}
      union
      select (${readings.createdAt} at time zone ${user.tz})::date as d from ${readings}
      where ${readings.userId} = ${user.id} and ${readings.kind} in (${kinds})
        and ${readings.status} = 'done'
    ) days
    where d < ${before}::date
    order by d desc
    limit ${q.limit + 1}
  `);
  const all = [...rows].map((r) => r.d);
  const page = all.slice(0, q.limit);
  const items = await loadLeaves(db, user, page);
  return {
    items,
    next_before: all.length > q.limit ? (page.at(-1) ?? null) : null,
  };
}
