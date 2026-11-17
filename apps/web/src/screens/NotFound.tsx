import { useNavigate } from 'react-router';
import { Notice } from '../components/Blocks';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <Screen where="Нет такой страницы">
      <Notice
        title="Такого листка нет"
        label="что случилось"
        actions={<Button onClick={() => void navigate('/')}>К листку</Button>}
      >
        <p>Ссылка устарела или в ней опечатка. Календарь на месте.</p>
      </Notice>
    </Screen>
  );
}
