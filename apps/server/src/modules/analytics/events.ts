import {
  CLIENT_EVENT_PROPS,
  ReadingKind,
  type ClientEventName,
  type EventsRequest,
} from '@ezokot/contracts';
import { CREDIT_KINDS } from '@ezokot/core';
import { z } from 'zod';
import type { DbOrTx } from '../../db/client';
import { events } from '../../db/schema';

/**
 * Белый список событий (docs/business-processes.md 4) и схема props каждого. В props только id,
 * виды, SKU и короткие коды: никаких текстов вопросов, имён и дат рождения (CLAUDE.md, правило 4).
 * Клиентские схемы лежат в contracts (их же проверяет `POST /events`), серверские здесь.
 */

/** Короткий код (SKU, вид, причина): старый SKU из orders тоже проходит, свободный текст нет. */
const code = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const id = z.number().int().positive();
const count = z.number().int().nonnegative();
/** Параметр запуска Telegram (`ref_…`, `compat_…`, `push_…`, `src_…`), обрезанный до 64. */
export const START_PARAM_MAX = 64;
const startParam = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const SERVER_EVENT_PROPS = {
  app_opened: z.strictObject({ start_param: startParam.optional() }),
  onboarding_completed: z.strictObject({}),
  reading_created: z.strictObject({ kind: ReadingKind, source: code, outcome: code.optional() }),
  reading_failed: z.strictObject({ kind: ReadingKind, code }),
  payment_succeeded: z.strictObject({ sku: code, stars: count }),
  payment_refunded: z.strictObject({
    sku: code,
    stars: count,
    credits_debited: count,
    admin_id: id,
  }),
  admin_grant: z.strictObject({ credit_kind: z.enum(CREDIT_KINDS), amount: id, admin_id: id }),
  compat_invite_created: z.strictObject({}),
  /** Ссылку совместимости открыла не автор: `pending` (ещё без даты), `paired`, `used`. */
  compat_invite_opened: z.strictObject({ status: code }),
  compat_paired: z.strictObject({ inviter_id: id.optional(), mode: z.enum(['link', 'manual']) }),
  referral_rewarded: z.strictObject({ inviter_id: id, inviter_rewarded: z.boolean() }),
  /** Новая пользовательница пришла по ссылке-подарку подруги. */
  gift_opened: z.strictObject({ inviter_id: id }),
  /** Листок оторван (первая карта дня за локальные сутки). По нему считаем D1 и D7. */
  leaf_torn: z.strictObject({ streak: count }),
  /** Подарок к первому листку лёг в запас и был потрачен на расклад. */
  welcome_gift_granted: z.strictObject({}),
  welcome_gift_used: z.strictObject({}),
  /** Хорар «небо молчит»: расклад вернулся в запас. */
  horary_unclear_refund: z.strictObject({}),
  push_mode_changed: z.strictObject({ mode: z.enum(['daily', 'quiet', 'off']) }),
  push_sent: z.strictObject({
    template: count,
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  safety_refusal: z.strictObject({ topic: code }),
  safety_crisis: z.strictObject({}),
  llm_fallback: z.strictObject({ kind: ReadingKind, reason: code }),
} as const;

export type ServerEventName = keyof typeof SERVER_EVENT_PROPS;
export type ServerEventProps = {
  [K in ServerEventName]: z.input<(typeof SERVER_EVENT_PROPS)[K]>;
};
export const SERVER_EVENT_NAMES = Object.keys(SERVER_EVENT_PROPS) as ServerEventName[];

/** Все имена белого списка: серверные и клиентские (без пересечений). */
export const EVENT_NAMES: readonly string[] = [
  ...SERVER_EVENT_NAMES,
  ...(Object.keys(CLIENT_EVENT_PROPS) as ClientEventName[]),
];

type PropsArg<N extends ServerEventName> =
  Record<never, never> extends ServerEventProps[N]
    ? [props?: ServerEventProps[N]]
    : [props: ServerEventProps[N]];

/**
 * Строка события после проверки props. Неверные props (ошибка в коде, не данные клиента) не
 * роняют вызывающую транзакцию (оплату, списание): событие пишется с `{props_invalid: true}`,
 * исходные props выкидываются, чтобы в базу не попало лишнее.
 */
export function serverEventRow<N extends ServerEventName>(
  userId: number | null,
  name: N,
  ...[props]: PropsArg<N>
): typeof events.$inferInsert {
  const parsed = SERVER_EVENT_PROPS[name].safeParse(props ?? {});
  return { userId, name, props: parsed.success ? parsed.data : { props_invalid: true } };
}

/** Записать серверное событие (можно внутри транзакции: `tx` вместо `db`). */
export async function track<N extends ServerEventName>(
  db: DbOrTx,
  userId: number | null,
  name: N,
  ...props: PropsArg<N>
): Promise<void> {
  await db.insert(events).values(serverEventRow(userId, name, ...props));
}

const isClientName = (s: string): s is ClientEventName => Object.hasOwn(CLIENT_EVENT_PROPS, s);

/**
 * Клиентский батч (`POST /events`): пишет только клиентские имена с верными props, остальное
 * отбрасывает молча (клиент не должен зацикливаться на повторах из-за одного кривого события).
 */
export async function trackClientEvents(
  db: DbOrTx,
  userId: number,
  batch: EventsRequest['events'],
): Promise<{ accepted: number; rejected: number }> {
  const rows: (typeof events.$inferInsert)[] = [];
  for (const e of batch) {
    if (!isClientName(e.name)) continue;
    const parsed = CLIENT_EVENT_PROPS[e.name].safeParse(e.props);
    if (parsed.success) rows.push({ userId, name: e.name, props: parsed.data });
  }
  if (rows.length > 0) await db.insert(events).values(rows);
  return { accepted: rows.length, rejected: batch.length - rows.length };
}

/** Нормализует start_param для `app_opened`: допустимые символы и не длиннее 64. */
export function startParamProp(raw: string | null | undefined): { start_param?: string } {
  if (!raw) return {};
  const s = raw.slice(0, START_PARAM_MAX);
  return startParam.safeParse(s).success ? { start_param: s } : {};
}

/** `POST /events`: событий в минуту на пользовательницу. */
export const EVENTS_RATE = {
  limit: 60,
  windowMs: 60_000,
  message: 'Слишком много событий, отправим позже',
};
