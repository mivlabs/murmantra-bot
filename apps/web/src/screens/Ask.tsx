import { useNavigate } from 'react-router';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { YESNO_PATH } from './paths';

/**
 * Заглушка главного флоу «Задать вопрос» (docs/business-processes.md 2.1а). Полный флоу с выбором
 * расклада и оплатой делает кусок 14; пока открыт короткий ответ «да или нет».
 */
export function Ask() {
  const navigate = useNavigate();
  return (
    <Screen veil="dim">
      <div className="flex flex-1 flex-col justify-center gap-3.5">
        <h1 className="title-on-art text-[38px]">о чём спросим?</h1>
        <Card label="скоро">
          <p className="m-0">
            Здесь можно будет задать любой вопрос и выбрать расклад: три карты, «что он думает» или
            точный ответ по звёздам. Пока доступен короткий ответ «да или нет».
          </p>
        </Card>
        <Button onClick={() => void navigate(YESNO_PATH, { replace: true })}>
          Спросить да или нет
        </Button>
        <Button variant="secondary" onClick={() => void navigate('/')}>
          На главную
        </Button>
      </div>
    </Screen>
  );
}
