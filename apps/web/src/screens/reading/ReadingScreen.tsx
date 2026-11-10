import type { Reading } from '@ezokot/contracts';
import { FOLLOWUP_PARENT_KINDS, getSku } from '@ezokot/core/browser';
import { useQuery } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { api } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingOrb } from '../../components/LoadingOrb';
import { PriceTag } from '../../components/PriceTag';
import { ReadingSections } from '../../components/ReadingSections';
import { Screen } from '../../components/Screen';
import { TarotCard } from '../../components/TarotCard';
import { useToast } from '../../components/Toast';
import { historyDate } from '../../lib/day';
import {
  cardsFromInput,
  KIND_LABELS,
  positionLabels,
  VERDICT_LABELS,
  verdictOf,
} from '../../lib/readings';
import { parseReadingNavState } from '../paths';
import { Followups } from './Followups';

/** Пауза до первого переворота и шаг между картами, с. */
const FIRST_FLIP_S = 0.35;
const FLIP_STEP_S = 0.55;
const HORARY_STARS = getSku('horary1').stars;

/**
 * Экран расклада. Только что созданный (`state.fresh`): карты по позициям спреда
 * переворачиваются по очереди, потом проявляется текст стримом. Из истории: карты сразу лицом
 * вверх. Под готовым раскладом на 3/5 карт уточнения и апселл хорара на тот же вопрос.
 */
export function ReadingScreen() {
  const { id = '' } = useParams();
  const location = useLocation();
  const nav = parseReadingNavState(location.state);
  const me = useMe();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['reading', id],
    queryFn: ({ signal }) => api.getReading(id, signal),
    enabled: id !== '',
  });
  const live = useLiveReading(q.data?.reading ?? null);
  const r = live.reading;

  if (q.isPending) {
    return (
      <Screen veil="dim">
        <div className="flex flex-1 items-center justify-center">
          <LoadingOrb label="открываем" />
        </div>
      </Screen>
    );
  }

  if (q.isError || !r) {
    const notFound = q.error && 'status' in q.error && q.error.status === 404;
    return (
      <Screen veil="dim">
        <div role="alert" className="flex flex-1 flex-col justify-center gap-3.5">
          <h1 className="title-on-art text-[38px]">{notFound ? 'не нашли' : 'не получилось'}</h1>
          <Card label="что случилось">
            <p className="m-0">{q.error?.message ?? 'Расклад не открылся'}</p>
          </Card>
          {!notFound && <Button onClick={() => void q.refetch()}>Попробовать ещё раз</Button>}
          <Button variant="secondary" onClick={() => void navigate('/')}>
            На главную
          </Button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen veil="dim">
      <header className="mt-1">
        <div className="caps caps-on-art">
          {KIND_LABELS[r.kind]} · {historyDate(r.created_at, new Date(), me.data?.tz)}
        </div>
        {nav.question && <h1 className="title-on-art mt-1 text-[32px]">«{nav.question}»</h1>}
      </header>
      <ReadingBody key={r.id} reading={r} live={live} fresh={nav.fresh === true} />
    </Screen>
  );
}

function ReadingBody({
  reading: r,
  live,
  fresh,
}: {
  reading: Reading;
  live: ReturnType<typeof useLiveReading>;
  fresh: boolean;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const cards = cardsFromInput(r.input);
  const labels = positionLabels(r.input, cards.length);
  const verdict = r.kind === 'yesno' ? verdictOf(r) : null;
  const many = cards.length > 1;
  const [revealed, setRevealed] = useState(!fresh || cards.length === 0);
  const done = r.output !== null;
  const tarotParent = FOLLOWUP_PARENT_KINDS.includes(r.kind);
  const upsell = done && r.question_id !== null && (tarotParent || r.kind === 'yesno');

  return (
    <>
      {cards.length > 0 && (
        <ol
          aria-label="Карты расклада"
          className={
            many
              ? 'm-0 flex list-none flex-wrap justify-center gap-x-2.5 gap-y-3 p-0'
              : 'm-0 flex list-none justify-center p-0'
          }
        >
          {cards.map((c, i) => (
            <li
              key={`${c.cardId}-${i}`}
              className={many ? 'w-[min(102px,30%)]' : 'w-[min(170px,46%)]'}
            >
              <TarotCard
                card={c}
                flipped
                instant={!fresh}
                delay={FIRST_FLIP_S + i * FLIP_STEP_S}
                onRevealed={i === cards.length - 1 ? () => setRevealed(true) : undefined}
              />
              {labels[i] && (
                <div className="caps caps-on-art mt-2 text-center text-[10.5px]">{labels[i]}</div>
              )}
            </li>
          ))}
        </ol>
      )}
      {revealed && (
        <m.div
          className="flex flex-col gap-3.5"
          initial={fresh ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        >
          {verdict && (
            <div
              className="title-on-art text-center font-display text-[46px] leading-none font-bold italic"
              aria-label={`Ответ: ${VERDICT_LABELS[verdict]}`}
            >
              {VERDICT_LABELS[verdict]}
            </div>
          )}
          {live.failed ? (
            <Card label="что случилось">
              <p className="m-0">
                {live.error?.message ??
                  'Этот расклад не дописался. Если тратился кредит, он уже вернулся на баланс.'}
              </p>
            </Card>
          ) : (
            <ReadingSections
              output={r.output}
              text={live.text}
              streaming={live.streaming}
              bodyLabel={r.kind === 'daily_card' ? 'энергия дня' : 'толкование'}
            />
          )}
          {done && tarotParent && <Followups parent={r} />}
          {upsell && (
            <Card variant="solid" label="хочешь точнее?">
              <p className="m-0 mb-3">
                Спроси звёзды: карта неба на минуту вопроса ответит да или нет и когда.
              </p>
              <Button
                variant="premium"
                trailing={<PriceTag stars={HORARY_STARS} className="bg-paper" />}
                // Хорар на тот же question_id подключат куски 17–18.
                onClick={() => toast.show('Точный ответ по звёздам откроется совсем скоро')}
              >
                Спросить звёзды
              </Button>
            </Card>
          )}
          <Button variant="secondary" onClick={() => void navigate('/')}>
            На главную
          </Button>
        </m.div>
      )}
    </>
  );
}
