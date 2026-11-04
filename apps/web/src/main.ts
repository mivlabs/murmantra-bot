import { authStatus, greeting } from './greeting';

type TelegramWebApp = {
  initData: string;
  initDataUnsafe: { user?: { first_name: string } };
  ready(): void;
  expand(): void;
};
const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;

const hello = document.getElementById('hello');
const auth = document.getElementById('auth');
if (hello) hello.textContent = greeting(tg?.initDataUnsafe.user?.first_name);

if (tg?.initData && auth) {
  tg.ready();
  tg.expand();
  fetch('/api/auth', { method: 'POST', headers: { Authorization: `tma ${tg.initData}` } })
    .then(async (res) => {
      const me = res.ok ? ((await res.json()) as { id?: number }) : undefined;
      auth.textContent = authStatus(res.status, me?.id);
    })
    .catch(() => {
      auth.textContent = 'auth: сеть недоступна';
    });
}
