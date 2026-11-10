import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { api } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingOrb } from '../../components/LoadingOrb';
import { ReadingSections } from '../../components/ReadingSections';
import { Screen } from '../../components/Screen';
import { TarotCard } from '../../components/TarotCard';
import { historyDate } from '../../lib/day';
import { cardsFromInput, KIND_LABELS, VERDICT_LABELS, verdictOf } from '../../lib/readings';

/**
 * Сохранённый расклад из истории: карты лицом вверх без анимации, вердикт для да/нет и текст.
 * Готовый reading рисуем как есть (без LLM); незаконченный дописывается стримом.
 */
export function ReadingScreen() {
  const { id = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['reading', id],
    queryFn: ({ signal }) => api.getReading(id, signal),
    enabled: id !== '',
  });
  const live = useLiveReading(q.data?.reading ?? null);
  const r = live.reading;
  const cards = cardsFromInput(r?.input);
  const verdict = r?.kind === 'yesno' ? verdictOf(r) : null;
  const many = cards.length > 1;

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
      </header>
      {cards.length > 0 && (
        <div className={many ? 'flex justify-center gap-2.5' : 'flex justify-center'}>
          {cards.map((c, i) => (
            <TarotCard
              key={`${c.cardId}-${i}`}
              className={many ? 'w-[min(102px,30%)]' : 'w-[min(170px,46%)]'}
              card={c}
              flipped
              instant
            />
          ))}
        </div>
      )}
      {verdict && (
        <div className="title-on-art text-center font-display text-[46px] leading-none font-bold italic">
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
      <Button variant="secondary" onClick={() => void navigate('/')}>
        На главную
      </Button>
    </Screen>
  );
}
