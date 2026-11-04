import { describe, expect, it } from 'vitest';
import { authStatus, greeting } from './greeting';

describe('greeting', () => {
  it('greets by name', () => expect(greeting('Маша')).toBe('Привет, Маша!'));
  it('asks to open in Telegram without a user', () =>
    expect(greeting(undefined)).toContain('Telegram'));
});

describe('authStatus', () => {
  it('shows id on success', () => expect(authStatus(200, 42)).toBe('auth: ok, id 42'));
  it('shows status on failure', () => expect(authStatus(401, undefined)).toBe('auth: ошибка 401'));
});
