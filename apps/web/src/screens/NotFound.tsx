import { useNavigate } from 'react-router';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-center gap-3.5">
        <h1 className="title-on-art text-[38px]">тут пусто</h1>
        <Card>
          <p className="m-0">Такой страницы нет. Вернёмся на главную?</p>
        </Card>
        <Button onClick={() => void navigate('/', { replace: true })}>На главную</Button>
      </div>
    </Screen>
  );
}
