import type { Db } from '../../db/client';
import { failedMessage, type BusEvent, type ReadingBus } from './bus';
import { horaryChartView, horaryFailureSchema, horaryInputSchema } from './horary';
import { getOwnReading, publicInput, toReadingView, type ReadingRow } from './readings';

/**
 * События SSE `GET /readings/:id/stream` (docs/architecture.md раздел 4):
 * `cards` (таро), `chart` (хорар) или `input` (матрица) → `delta`* → `done` | `error`.
 * `ping` транспорт пишет комментарием.
 */
export type StreamEvent =
  | { event: 'cards' | 'input' | 'chart'; data: unknown }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: { reading: ReturnType<typeof toReadingView> } }
  | { event: 'error'; data: { code: string; message: string } }
  | { event: 'ping' };

const TAROT_KINDS = new Set(['daily_card', 'yesno', 'tarot3', 'tarot5', 'followup']);

/** Первое событие: что посчитал сервер. Для хорара данные колеса (`chart`). */
function firstEvent(row: ReadingRow): StreamEvent {
  if (TAROT_KINDS.has(row.kind)) return { event: 'cards', data: row.input };
  if (row.kind === 'horary') {
    const inp = horaryInputSchema.safeParse(row.input);
    if (inp.success) return { event: 'chart', data: horaryChartView(inp.data) };
  }
  return { event: 'input', data: publicInput(row) };
}

export interface StreamDeps {
  db: Db;
  bus: ReadingBus;
  /** Сколько ждём завершения, прежде чем закрыть поток (sweeper закрывает зависшие за 3–8 мин). */
  maxWaitMs?: number;
  pingMs?: number;
}

/**
 * Отдаёт reading потоком. Подписка на шину идёт до повторного чтения из БД, поэтому завершение
 * между чтением и подпиской не теряется: уже готовый reading сразу получает `done`, подключение
 * посреди генерации получает накопленный текст одной дельтой и дальше живые дельты.
 */
export async function streamReading(
  deps: StreamDeps,
  row: ReadingRow,
  send: (ev: StreamEvent) => Promise<void>,
  onAbort: (fn: () => void) => void,
): Promise<void> {
  const maxWaitMs = deps.maxWaitMs ?? 5 * 60_000;
  const pingMs = deps.pingMs ?? 15_000;
  await send(firstEvent(row));

  const queue: BusEvent[] = [];
  let wake: (() => void) | null = null;
  let aborted = false;
  const sub = deps.bus.subscribe(row.id, (ev) => {
    queue.push(ev);
    wake?.();
  });
  onAbort(() => {
    aborted = true;
    wake?.();
  });

  const finalFromDb = async (fresh: ReadingRow): Promise<boolean> => {
    if (fresh.status === 'done') {
      await send({ event: 'done', data: { reading: toReadingView(fresh) } });
      return true;
    }
    if (fresh.status === 'failed') {
      // Хорар за полярным кругом: свой код и понятный текст вместо общей ошибки генерации.
      const f = horaryFailureSchema.safeParse(fresh.input);
      await send({
        event: 'error',
        data: f.success
          ? { code: f.data.failure.code, message: f.data.failure.message }
          : { code: 'generation_failed', message: failedMessage(fresh.source) },
      });
      return true;
    }
    return false;
  };

  try {
    if (await finalFromDb(await getOwnReading(deps.db, row.userId, row.id))) return;
    if (sub.snapshot) await send({ event: 'delta', data: { text: sub.snapshot } });

    const deadline = Date.now() + maxWaitMs;
    while (!aborted) {
      const ev = queue.shift();
      if (!ev) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;
        let timer: NodeJS.Timeout | undefined;
        const ticked = await new Promise<boolean>((resolve) => {
          wake = () => resolve(false);
          timer = setTimeout(() => resolve(true), Math.min(pingMs, remaining));
        });
        clearTimeout(timer);
        wake = null;
        if (ticked && queue.length === 0 && !aborted) await send({ event: 'ping' });
        continue;
      }
      if (ev.type === 'delta') await send({ event: 'delta', data: { text: ev.text } });
      else if (ev.type === 'done')
        return void (await send({ event: 'done', data: { reading: ev.reading } }));
      else
        return void (await send({ event: 'error', data: { code: ev.code, message: ev.message } }));
    }
    if (aborted) return;
    if (await finalFromDb(await getOwnReading(deps.db, row.userId, row.id))) return;
    await send({
      event: 'error',
      data: { code: 'timeout', message: 'Генерация затянулась, загляни чуть позже' },
    });
  } finally {
    sub.unsubscribe();
  }
}
