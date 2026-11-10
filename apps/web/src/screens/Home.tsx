import { Link, useNavigate } from 'react-router';
import { PORTRAIT_PATH } from '../app/Gate';
import { useSession } from '../app/session';
import { isTelegram } from '../app/telegram';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';

/**
 * Временная главная до куска 13. Вход уже проверил Gate; здесь путь к сохранённому портрету
 * и служебная строка без персданных (только id).
 */
export function Home() {
  const session = useSession();
  const navigate = useNavigate();
  const where = isTelegram() ? 'telegram' : 'браузер';

  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-end gap-3.5">
        <div>
          <div className="caps caps-on-art">таро · матрица судьбы · хорар</div>
          <h1 className="title-on-art mt-1 text-[44px]">мурмантра</h1>
        </div>
        <Card label="скоро">
          <p className="m-0">Здесь появится главная. Пока можно открыть свой портрет по матрице.</p>
        </Card>
        <Button onClick={() => void navigate(PORTRAIT_PATH)}>Мой портрет ✦</Button>
        <div className="caps caps-on-art text-center text-[10.5px]">
          {where} · id {session.data?.id ?? '—'}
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
