import {
  CreatableReadingKind,
  type QuestionOption,
  type QuestionResponse,
} from '@ezokot/contracts';
import { CATALOG, DEFAULT_SKU_FOR_CREDIT, READING_CREDIT_KIND } from '@ezokot/core';
import type { Db } from '../../db/client';
import { questions } from '../../db/schema';
import { AppError } from '../../errors';
import { classifyQuestion, safetyResponseFor } from '../../llm/classify';
import type { ModelOverrides } from '../../llm/products';
import { costUsd, recordSpend, type AlertOptions } from '../../llm/spend';
import type { LlmClient } from '../../llm/types';
import type { Logger } from '../../logger';
import { getBalances } from '../credits/credits';
import { recordEvent } from '../events/events';
import { freeLimitsView, freeUsageToday } from '../readings/readings';
import type { User } from '../users/users';
import { allowedKindsFor, type StoredClassification } from './kinds';

export { allowedKindsFor, type StoredClassification } from './kinds';

export interface QuestionsDeps {
  db: Db;
  llm: LlmClient;
  logger: Logger;
  overrides?: ModelOverrides;
  /** Алерт об общем дневном расходе LLM (recordSpend). */
  alert?: AlertOptions;
  now?: () => Date;
}

const SAFETY_MESSAGE = 'На такой вопрос я не гадаю';

/**
 * `POST /questions`: классификатор (fail closed) → отказ по safety или сохранённый вопрос
 * с вариантами ответа и ценами с сервера. Кредит здесь не тратится.
 */
export async function askQuestion(
  deps: QuestionsDeps,
  user: User,
  text: string,
): Promise<QuestionResponse> {
  let res: Awaited<ReturnType<typeof classifyQuestion>>;
  try {
    res = await classifyQuestion(deps.llm, text, deps.overrides);
  } catch (err) {
    // Без классификатора вопрос дальше не пускаем (business-processes.md 2.9).
    deps.logger.warn({ err: err instanceof Error ? err.name : 'unknown' }, 'classifier failed');
    throw new AppError('unavailable', 'Не получилось прочитать вопрос, попробуй через минуту', 503);
  }
  if (res.usage && res.model) {
    await recordSpend(deps.db, 'service', costUsd(res.model, res.usage), {
      ...(deps.now ? { now: deps.now() } : {}),
      ...(deps.alert ? { alert: deps.alert } : {}),
    });
  }

  const c = res.classification;
  const refusal = safetyResponseFor(c);
  if (refusal) {
    // Текст вопроса не сохраняем и не пишем в событие.
    if (c.safety === 'crisis') await recordEvent(deps.db, user.id, 'safety_crisis');
    else
      await recordEvent(deps.db, user.id, 'safety_refusal', {
        topic: c.forbidden_topic ?? 'unknown',
      });
    throw new AppError('safety_refused', SAFETY_MESSAGE, 422, {
      refusal,
      crisis: c.safety === 'crisis',
    });
  }

  const stored: StoredClassification = {
    topic: c.topic,
    house: c.house,
    quesited: c.quesited_label,
    is_yes_no: c.is_yes_no,
    safety: 'ok',
  };
  const [row] = await deps.db
    .insert(questions)
    .values({
      userId: user.id,
      text,
      normalized: c.normalized_question || text,
      classification: stored,
    })
    .returning({ id: questions.id });
  if (!row) throw new Error('insert question returned nothing');

  return {
    question_id: row.id,
    classification: {
      normalized_question: c.normalized_question,
      topic: c.topic,
      house: c.house,
      is_yes_no: c.is_yes_no,
    },
    options: await optionsFor(deps, user, stored),
  };
}

async function optionsFor(
  deps: QuestionsDeps,
  user: User,
  c: StoredClassification,
): Promise<QuestionOption[]> {
  const now = deps.now?.() ?? new Date();
  const [balances, usage] = await Promise.all([
    getBalances(deps.db, user.id),
    freeUsageToday(deps.db, user, now),
  ]);
  const limits = freeLimitsView(usage);
  // Предлагаем только то, что можно создать через POST /readings (хорар появится в куске 17).
  const creatable = CreatableReadingKind.options as readonly string[];
  return allowedKindsFor(c)
    .filter((kind) => creatable.includes(kind))
    .map((kind) => {
      const creditKind = READING_CREDIT_KIND[kind];
      if (!creditKind) throw new Error(`no credit kind for ${kind}`);
      const sku = CATALOG[DEFAULT_SKU_FOR_CREDIT[creditKind]];
      return {
        kind,
        sku: sku.id,
        stars: sku.stars,
        free: kind === 'yesno' && limits.yesno_free,
        has_credit: (balances[creditKind] ?? 0) > 0,
      };
    });
}
