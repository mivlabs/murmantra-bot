export function greeting(firstName: string | undefined): string {
  return firstName ? `Привет, ${firstName}!` : 'Открой меня через Telegram: t.me/ezokot_bot/app';
}

/** Только статус и id: без персданных на экране заглушки. */
export function authStatus(status: number, meId: number | undefined): string {
  return status === 200 && meId !== undefined ? `auth: ok, id ${meId}` : `auth: ошибка ${status}`;
}
