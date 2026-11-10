/**
 * Ручная настройка промптов: прогоняет продукт на тестовых данных из `src/llm/samples.ts`
 * против реального Anthropic API и печатает ответ, разбор и стоимость. Платно, в CI не запускать.
 *
 *   pnpm -F server llm:try <kind>                 продукт (daily_card, tarot3, horary, ...)
 *   pnpm -F server llm:try classifier "<вопрос>"  классификатор вопроса
 */
import { classifyQuestion } from '../src/llm/classify';
import { AnthropicLlmClient } from '../src/llm/client';
import { LLM_KINDS, type LlmKind } from '../src/llm/inputs';
import { parseReading } from '../src/llm/parse';
import { buildReadingRequest, modelOverridesFromConfig } from '../src/llm/products';
import { SAMPLES } from '../src/llm/samples';
import { costUsd } from '../src/llm/spend';
import type { LlmUsage } from '../src/llm/types';
import { loadConfig } from '../src/config';

const config = loadConfig();
const [kindArg, ...rest] = process.argv.slice(2);
const usageHint = `Использование: llm:try <${[...LLM_KINDS, 'classifier'].join('|')}> ["вопрос для classifier"]`;

if (!config.ANTHROPIC_API_KEY) {
  console.error('Нужен ANTHROPIC_API_KEY в .env');
  process.exit(1);
}
if (!kindArg) {
  console.error(usageHint);
  process.exit(1);
}

const client = new AnthropicLlmClient({ apiKey: config.ANTHROPIC_API_KEY });
const overrides = modelOverridesFromConfig(config);

function printCost(model: string, usage: LlmUsage, ms: number) {
  console.log(
    `\nмодель: ${model}; токены: вход ${usage.inputTokens}, выход ${usage.outputTokens}, ` +
      `кэш чтение ${usage.cacheReadTokens}, кэш запись ${usage.cacheWriteTokens}; ` +
      `стоимость: $${costUsd(model, usage).toFixed(5)}; время: ${(ms / 1000).toFixed(1)} с`,
  );
}

const started = Date.now();

if (kindArg === 'classifier') {
  const question = rest.join(' ').trim() || 'Вернётся ли ко мне бывший?';
  const res = await classifyQuestion(client, question, overrides);
  console.log(JSON.stringify(res.classification, null, 2));
  if (res.usage && res.model) printCost(res.model, res.usage, Date.now() - started);
  else console.log(`\nрешение по правилам (${res.source}), без вызова API`);
} else if ((LLM_KINDS as readonly string[]).includes(kindArg)) {
  const kind = kindArg as LlmKind;
  const req = buildReadingRequest(kind, SAMPLES[kind] as never, overrides);
  console.log(`--- ${kind}: ${req.model}, effort ${req.effort}, max_tokens ${req.maxTokens} ---\n`);
  const stream = client.stream(req);
  for await (const delta of stream) process.stdout.write(delta);
  const result = await stream.final();
  console.log(`\n\n--- разбор (stop_reason: ${result.stopReason}) ---`);
  console.log(JSON.stringify(parseReading(result.text), null, 2));
  printCost(result.model, result.usage, Date.now() - started);
} else {
  console.error(`Неизвестный продукт: ${kindArg}\n${usageHint}`);
  process.exit(1);
}
