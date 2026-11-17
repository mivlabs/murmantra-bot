import { seededRng } from '@ezokot/core';
import pino from 'pino';
import { afterAll, beforeEach, vi } from 'vitest';
import { createApp } from '../app';
import { questions } from '../db/schema';
import { grant } from '../modules/credits/credits';
import { completeOnboarding, upsertUser } from '../modules/users/users';
import { createServices } from '../services';
import { setupTestDb } from './db';
import { READING_TEXT, SwitchableLlm } from './llm';

/**
 * Общая обвязка интеграционных тестов роутов чтения (вопросы, расклады, карта дня, SSE).
 * Тесты разнесены по нескольким файлам, чтобы Vitest гонял их параллельно (у каждого воркера
 * своя схема в тестовой БД). Хуки beforeEach/afterAll регистрируются в файле, который это импортирует.
 */
export const USER = 100;
export const logger = pino({ level: 'silent' });
// Сценарии делают по 10–20 запросов к удалённой тестовой БД, общих 30 с не хватает.
vi.setConfig({ testTimeout: 180_000 });
export const t = await setupTestDb();
afterAll(t.close);

export const okClassification = {
  safety: 'ok',
  normalized_question: 'Вернётся ли ко мне бывший партнёр?',
  topic: 'love',
  house: 7,
  quesited_label: 'бывший партнёр',
  is_yes_no: true,
};
export const usage = {
  inputTokens: 1000,
  outputTokens: 500,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

export let llm: SwitchableLlm;
export let notify: ReturnType<typeof vi.fn<(text: string) => Promise<number>>>;
export let services: ReturnType<typeof createServices>;
export let app: ReturnType<typeof createApp>;

export function build(opts: { freeCapUsd?: number } = {}) {
  services = createServices({
    db: t.db,
    logger,
    llm,
    notify,
    freeCapUsd: opts.freeCapUsd ?? 2,
    alertUsd: 10,
    rng: seededRng(42),
  });
  app = createApp({ db: t.db, logger, auth: { devUserId: USER }, services });
}

beforeEach(async () => {
  await t.reset();
  llm = new SwitchableLlm({ text: READING_TEXT, json: okClassification, usage });
  notify = vi.fn<(text: string) => Promise<number>>(async () => 1);
  build();
  await upsertUser(t.db, { id: USER, first_name: 'Маша' }, null);
  await completeOnboarding(t.db, USER, { display_name: 'Маша', birth_date: '1990-05-17' });
});

/** Подменить сервисы (например, хук invoice_url) и пересобрать app. */
export function useServices(next: ReturnType<typeof createServices>) {
  services = next;
  app = createApp({ db: t.db, logger, auth: { devUserId: USER }, services });
}

export const json = { 'content-type': 'application/json' };
export const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: json, body: JSON.stringify(body) });
export const get = (path: string) => app.request(path);

export type ReadingJson = {
  id: string;
  kind: string;
  status: string;
  source: string;
  is_fallback: boolean;
  input: Record<string, unknown>;
  output: {
    title: string;
    paragraphs: string[];
    advice: string;
    quote: string;
    verdict?: string;
  } | null;
  question?: string | null;
};
export const readingOf = async (res: Response) =>
  ((await res.json()) as { reading: ReadingJson }).reading;

export async function grantCredits(
  kind: Parameters<typeof grant>[1]['creditKind'],
  amount: number,
  userId = USER,
) {
  await grant(t.db, { userId, creditKind: kind, amount, reason: 'admin' });
}

export async function insertQuestion(
  over: Partial<{ is_yes_no: boolean; topic: string; text: string }> = {},
) {
  const [q] = await t.db
    .insert(questions)
    .values({
      userId: USER,
      text: over.text ?? 'Вернётся ли Саша?',
      normalized: 'Вернётся ли бывший партнёр?',
      classification: {
        topic: over.topic ?? 'love',
        house: 7,
        quesited: 'бывший партнёр',
        is_yes_no: over.is_yes_no ?? true,
        safety: 'ok',
      },
    })
    .returning({ id: questions.id });
  return q!.id;
}

export async function readSse(res: Response, until?: (text: string) => boolean): Promise<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    text += dec.decode(value, { stream: true });
    if (until?.(text)) {
      await reader.cancel();
      break;
    }
  }
  return text;
}

export function sseEvents(text: string): { event: string; data: unknown }[] {
  return text
    .split('\n\n')
    .filter((b) => b.includes('event:'))
    .map((block) => {
      const event = /^event: (.*)$/m.exec(block)?.[1] ?? '';
      const data = block
        .split('\n')
        .filter((l) => l.startsWith('data: '))
        .map((l) => l.slice(6))
        .join('\n');
      return { event, data: JSON.parse(data) as unknown };
    });
}
