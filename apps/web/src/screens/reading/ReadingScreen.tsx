import type { Reading } from '@ezokot/contracts';
import { FOLLOWUP_PARENT_KINDS, getSku } from '@ezokot/core/browser';
import { useQuery } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { useEffect, useState } from 'react';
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
import { historyDate } from '../../lib/day';
import {
  cardsFromInput,
  KIND_LABELS,
  positionLabels,
  VERDICT_LABELS,
  verdictOf,
} from '../../lib/readings';
import { HoraryResult } from '../horary/HoraryResult';
import { useHoraryAsk } from '../horary/useHoraryAsk';
import { parseReadingNavState } from '../paths';
import { useShareReading } from '../share/useShareReading';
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
  // Нормализованный вопрос отдаёт только `GET /readings/:id`: в `done` стрима его нет.
  const question = q.data?.reading.question ?? null;
  // `fresh` из навигации — только на первый показ: сбрасываем в history.state, чтобы
  // перезапуск и возврат назад не проигрывали переворот снова.
  const [freshId, setFreshId] = useState<string | null>(nav.fresh ? id : null);
  const fresh = nav.fresh === true || freshId === id;
  // «Звёзды уже ответили»: тоже только на первый показ после повторного вопроса.
  const [repeatId, setRepeatId] = useState<string | null>(nav.repeat ? id : null);
  const repeat = nav.repeat === true || repeatId === id;
  const { pathname, search, hash } = location;
  useEffect(() => {
    if (!nav.fresh && !nav.repeat) return;
    if (nav.fresh) setFreshId(id);
    if (nav.repeat) setRepeatId(id);
    void navigate({ pathname, search, hash }, { replace: true, state: null });
  }, [nav.fresh, nav.repeat, id, navigate, pathname, search, hash]);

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
        {question && <h1 className="title-on-art mt-1 text-[32px]">«{question}»</h1>}
      </header>
      {r.kind === 'horary' ? (
        <HoraryResult
          key={r.id}
          reading={r}
          live={live}
          fresh={fresh}
          repeat={repeat}
          tz={me.data?.tz}
        />
      ) : (
        <ReadingBody key={r.id} reading={r} live={live} fresh={fresh} />
      )}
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
  const me = useMe();
  const horary = useHoraryAsk();
  const share = useShareReading();
  const cards = cardsFromInput(r.input);
  const labels = positionLabels(r.input, cards.length);
  const verdict = r.kind === 'yesno' ? verdictOf(r) : null;
  const many = cards.length > 1;
  const [revealed, setRevealed] = useState(!fresh || cards.length === 0);
  const done = r.output !== null;
  const tarotParent = FOLLOWUP_PARENT_KINDS.includes(r.kind);
  /** Кризисное уточнение: на экране больше ничего не продаём (business-processes 2.9). */
  const [crisis, setCrisis] = useState(false);
  const upsell = !crisis && done && r.question_id !== null && (tarotParent || r.kind === 'yesno');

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
            <div className="title-on-art text-center font-display text-[46px] leading-none font-bold italic">
              <span className="sr-only">Ответ: </span>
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
          {done && tarotParent && <Followups parent={r} onCrisis={() => setCrisis(true)} />}
          {upsell && (
            <Card variant="solid" label="хочешь точнее?">
              <p className="m-0 mb-3">
                Спроси звёзды: карта неба на минуту вопроса ответит да или нет и когда.
              </p>
              <Button
                variant="premium"
                trailing={
                  (me.data?.balances?.horary ?? 0) > 0 ? undefined : (
                    <PriceTag stars={HORARY_STARS} className="bg-paper" />
                  )
                }
                loading={horary.busy}
                onClick={() => r.question_id && void horary.ask(r.question_id)}
              >
                Спросить звёзды
              </Button>
            </Card>
          )}
          {done && <Button onClick={() => share.open(r.id, r.kind)}>В сторис</Button>}
          <Button variant="secondary" onClick={() => void navigate('/')}>
            На главную
          </Button>
        </m.div>
      )}
      {horary.elements}
      {share.elements}
    </>
  );
}
