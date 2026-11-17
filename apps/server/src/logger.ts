import pino from 'pino';
import type { Config } from './config';

export type { Logger } from 'pino';

export function createLogger(config: Pick<Config, 'NODE_ENV' | 'LOG_LEVEL'>) {
  const level = config.LOG_LEVEL ?? (config.NODE_ENV === 'test' ? 'silent' : 'info');
  return pino({
    level,
    // Тексты вопросов, даты рождения и имена не логируем (CLAUDE.md, правило 4).
    redact: ['req.headers.authorization', 'authorization', 'initData'],
    ...(config.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty', options: { colorize: true } } }
      : {}),
  });
}
