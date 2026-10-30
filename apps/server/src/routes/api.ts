import { Hono } from 'hono';
import type { AppEnv } from '../types';

// Заготовка: роуты появятся в следующих срезах (авторизация, readings, ...).
export function apiRoutes() {
  return new Hono<AppEnv>();
}
