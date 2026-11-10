import { m } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ReadingSections } from '../../components/ReadingSections';
import { Screen } from '../../components/Screen';
import { TarotCard } from '../../components/TarotCard';
import { track } from '../../lib/analytics';
import { dayLabel, zonedParts } from '../../lib/day';
import { cardsFromInput } from '../../lib/readings';
import { ASK_PATH } from '../paths';
import { useShareReading } from '../share/useShareReading';
import { useDaily } from './useDaily';

/**
 * Карта дня: рубашка → «Вытянуть» → переворот → трактовка стримом. Повторное открытие за сутки
 * сразу показывает открытую карту и сохранённый текст.
 */
export function Daily() {
  const d = useDaily();
  const me = useMe();
  const navigate = useNavigate();
  const live = useLiveReading(d.reading);
  const share = useShareReading();
  const [revealed, setRevealed] = useState(false);

  const card = cardsFromInput(d.reading?.input)[0] ?? null;
  const today = dayLabel(zonedParts(new Date(), me.data?.tz));
  const doneId = live.reading?.output ? live.reading.id : null;

  useEffect(() => {
    if (d.phase !== 'drawn') setRevealed(false);
  }, [d.phase]);
  useEffect(() => {
    if (doneId) track('free_result_viewed', { kind: 'daily_card' }, `free_result_viewed:${doneId}`);
  }, [doneId]);

  return (
    <Screen veil={d.phase === 'drawn' ? 'dim' : 'none'}>
      <header className="mt-1.5 text-center">
        <div className="caps caps-on-art">{today} · карта дня</div>
        <h1 className="title-on-art mt-1 text-[30px]">Твоя карта на сегодня</h1>
      </header>

      <div className="flex justify-center">
        <TarotCard
          className="w-[min(210px,58%)]"
          card={card}
          flipped={d.phase === 'drawn'}
          instant={d.instant}
          onTapBack={d.phase === 'ready' ? d.draw : undefined}
          backLabel="Вытянуть карту дня"
          onRevealed={() => setRevealed(true)}
        />
      </div>

      {d.phase === 'error' && d.error ? (
        <div role="alert" className="flex flex-col gap-3.5">
          <Card label={d.error.kind === 'network' ? 'проверь интернет' : 'что случилось'}>
            <p className="m-0">{d.error.message}</p>
          </Card>
          <Button onClick={d.draw}>Попробовать ещё раз</Button>
        </div>
      ) : d.phase === 'drawn' ? (
        revealed && (
          <m.div
            className="flex flex-col gap-3.5"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          >
            {live.failed ? (
              <div role="alert" className="flex flex-col gap-3.5">
                <Card label="что случилось">
                  <p className="m-0">
                    {live.error?.message ?? 'Трактовка не дописалась. Попробуй ещё раз.'}
                  </p>
                </Card>
                <Button onClick={d.draw}>Попробовать ещё раз</Button>
              </div>
            ) : (
              <ReadingSections
                output={live.reading?.output}
                text={live.text}
                streaming={live.streaming}
                bodyLabel="энергия дня"
              />
            )}
            {live.reading?.output && (
              <div className="flex gap-2.5 [&>*]:flex-1">
                <Button variant="secondary" onClick={() => void navigate(ASK_PATH)}>
                  Задать вопрос
                </Button>
                <Button onClick={() => live.reading && share.open(live.reading.id, 'daily_card')}>
                  В сторис
                </Button>
              </div>
            )}
            <p className="caps caps-on-art m-0 text-center text-[10.5px]">
              одна карта в сутки · завтра будет новая
            </p>
          </m.div>
        )
      ) : (
        <div className="mt-auto flex flex-col gap-2.5">
          <p className="caps caps-on-art m-0 text-center text-[10.5px]">
            {d.phase === 'checking' || (d.phase === 'drawing' && !d.instant)
              ? 'тасуем колоду'
              : 'сосредоточься на дне и тяни'}
          </p>
          <Button
            size="lg"
            loading={d.phase === 'drawing' || d.phase === 'checking'}
            onClick={d.draw}
          >
            Вытянуть карту
          </Button>
        </div>
      )}
      {share.elements}
    </Screen>
  );
}
