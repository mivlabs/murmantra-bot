import { getSku } from '@ezokot/core/browser';
import { Link, useNavigate } from 'react-router';
import { PORTRAIT_PATH } from '../app/Gate';
import { useMe } from '../app/me';
import { useSession } from '../app/session';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { PaywallSheet } from '../components/PaywallSheet';
import { PriceTag } from '../components/PriceTag';
import { Screen } from '../components/Screen';
import { Pill, Tile } from '../components/Tile';
import { COMPAT_PATH, INVITE_PATH } from '../lib/compat';
import { dayLabel, greeting, zonedParts } from '../lib/day';
import { dailyTile, yesNoTile } from '../lib/home';
import { balanceItems } from '../lib/readings';
import { useFullMatrix } from './matrix/useFullMatrix';
import { ASK_PATH, DAILY_PATH, HISTORY_PATH, SETTINGS_PATH, YESNO_PATH } from './paths';

// Цены для показа (как на портрете: `/catalog` на сервере ещё нет). Списывает и считает сервер.
const YESNO_STARS = getSku('yesno_extra').stars;
const COMPAT_STARS = getSku('compat_full').stars;
const MATRIX_STARS = getSku('matrix_full').stars;

/**
 * Главная (концепт v6, экран home): приветствие по времени суток и дата, главное действие
 * «Задать вопрос», плитки бесплатных и платных продуктов, балансы кредитов. Лимиты и балансы
 * из `GET /me`, он перезапрашивается при открытии и после полуночи.
 */
export function Home() {
  const session = useSession();
  const me = useMe();
  const navigate = useNavigate();
  const fullMatrix = useFullMatrix();

  const profile = me.data ?? session.data;
  const now = zonedParts(new Date(), profile?.tz);
  const daily = dailyTile(me.data);
  const yesno = yesNoTile(me.data, YESNO_STARS);
  const balances = balanceItems(me.data?.balances);

  return (
    <Screen>
      <header className="mt-2">
        <div className="caps caps-on-art">{dayLabel(now)}</div>
        <h1 className="title-on-art mt-1 text-[36px]">
          {greeting(now.hour, profile?.display_name ?? profile?.first_name)}
        </h1>
      </header>

      <div className="mt-auto flex flex-col gap-3">
        {balances.length > 0 && (
          <Card variant="solid" label="твои кредиты" className="py-3">
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {balances.map((b) => (
                <li
                  key={b.kind}
                  className="rounded-full border border-line px-2.5 py-0.5 text-[13px] font-semibold"
                >
                  {b.label} <span className="font-mono text-gold-text">×{b.count}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Button size="lg" onClick={() => void navigate(ASK_PATH)}>
          Задать вопрос ✦
        </Button>

        <Tile
          icon="☀︎"
          title="Карта дня"
          subtitle={
            daily.state === 'opened'
              ? 'Сегодня уже открыта, загляни ещё раз'
              : 'Тяни и узнай, чего ждать сегодня'
          }
          pill={
            daily.state === 'free' ? (
              <Pill>бесплатно</Pill>
            ) : daily.state === 'opened' ? (
              <Pill>открыта</Pill>
            ) : undefined
          }
          onClick={() => void navigate(DAILY_PATH)}
        />
        <Tile
          icon="◐"
          title="Да или нет"
          subtitle="Короткий ответ одной картой"
          pill={
            yesno.state === 'free' ? (
              <Pill>1 бесплатно</Pill>
            ) : yesno.state === 'credit' ? (
              <Pill>кредит ×{yesno.count}</Pill>
            ) : yesno.state === 'paid' ? (
              <PriceTag stars={yesno.stars} />
            ) : undefined
          }
          onClick={() => void navigate(YESNO_PATH)}
        />
        <Tile
          icon="♡"
          title="Совместимость"
          subtitle="Две даты и разбор вашей пары"
          pill={<PriceTag stars={COMPAT_STARS} tone="rose" />}
          onClick={() => void navigate(COMPAT_PATH)}
        />
        <Tile
          icon="◉"
          title="Полная матрица"
          subtitle="Деньги, любовь, кармический хвост"
          pill={
            (me.data?.balances?.matrix_full ?? 0) > 0 ? (
              <Pill tone="lilac">кредит</Pill>
            ) : (
              <PriceTag stars={MATRIX_STARS} tone="lilac" />
            )
          }
          busy={fullMatrix.busy}
          onClick={() => void fullMatrix.start()}
        />
        <Tile
          icon="❀"
          title="Пригласи подругу"
          subtitle="Расклад «Три карты» в подарок вам обеим"
          pill={<Pill tone="rose">подарок</Pill>}
          onClick={() => void navigate(INVITE_PATH)}
        />
        <Tile
          icon="✦"
          title="Мой портрет"
          subtitle="Три энергии твоей даты рождения"
          onClick={() => void navigate(PORTRAIT_PATH)}
        />

        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button variant="secondary" onClick={() => void navigate(HISTORY_PATH)}>
            История раскладов
          </Button>
          <Button
            variant="secondary"
            className="w-auto px-4"
            aria-label="Настройки"
            onClick={() => void navigate(SETTINGS_PATH)}
          >
            ⚙︎
          </Button>
        </div>

        {import.meta.env.DEV && (
          <Link to="/dev/kit" className="caps caps-on-art text-center underline">
            дизайн-система
          </Link>
        )}
      </div>
      <PaywallSheet
        {...fullMatrix.sheet}
        note="Деньги, любовь, кармический хвост: вся матрица целиком."
      />
    </Screen>
  );
}
