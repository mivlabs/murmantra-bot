import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api/client';
import { isTelegram } from '../app/telegram';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';

/**
 * Временная главная: каркас до экранов кусков 12–14. Проверяет авторизацию (`POST /auth`)
 * и показывает только статус и id, без персданных.
 */
export function Home() {
  const auth = useQuery({ queryKey: ['auth'], queryFn: () => api.auth() });
  const where = isTelegram() ? 'telegram' : 'браузер';
  const status = auth.isPending
    ? 'проверяем вход…'
    : auth.isError
      ? `вход не удался: ${auth.error.message}`
      : `вход ок · id ${auth.data.id}`;

  return (
    <Screen veil="none">
      <div className="flex flex-1 flex-col justify-end gap-3.5">
        <div>
          <div className="caps caps-on-art">таро · матрица судьбы · хорар</div>
          <h1 className="title-on-art mt-1 text-[44px]">мурмантра</h1>
        </div>
        <Card label="скоро">
          <p className="m-0">Здесь появится главная. Пока это каркас приложения.</p>
        </Card>
        <div className="caps caps-on-art text-center text-[10.5px]">
          {where} · {status}
        </div>
        {import.meta.env.DEV && (
          <Link to="/dev/kit" className="caps caps-on-art text-center underline">
            дизайн-система
          </Link>
        )}
      </div>
    </Screen>
  );
}
