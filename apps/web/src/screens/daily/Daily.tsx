import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useLeaf } from '../../app/leaf';
import { useMe } from '../../app/me';
import { Inset, Label, Notice } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { CardArt, cardInfo } from '../../components/CardArt';
import { LoadingFill } from '../../components/Loading';
import { Tag } from '../../components/marks';
import { Screen } from '../../components/Screen';
import { track } from '../../lib/analytics';
import { dateLabel } from '../../lib/day';
import { cardsFromInput } from '../../lib/readings';
import { S } from '../../lib/text';
import { ASK_PATH } from '../paths';
import { useShareReading } from '../share/useShareReading';

/**
 * Карта дня целиком: крупная карта сегодняшнего листка, о чём этот день и совет. Карту тянет
 * сервер, когда листок отрывают; если он ещё висит, возвращаем на главную его оторвать.
 */
export function Daily() {
  const me = useMe();
  const leaf = useLeaf(me.data?.tz);
  const navigate = useNavigate();
  const share = useShareReading();
  const daily = leaf.data?.today.daily ?? null;
  const doneId = daily?.output ? daily.id : null;

  useEffect(() => {
    if (doneId) track('free_result_viewed', { kind: 'daily_card' }, `free_result_viewed:${doneId}`);
  }, [doneId]);

  if (leaf.isPending) {
    return (
      <Screen where="Листок">
        <LoadingFill label="листаем календарь" />
      </Screen>
    );
  }
  if (leaf.isError) {
    return (
      <Screen where="Листок">
        <Notice
          alert
          label="что случилось"
          actions={<Button onClick={() => void leaf.refetch()}>Попробовать ещё раз</Button>}
        >
          <p>{leaf.error.message}</p>
        </Notice>
      </Screen>
    );
  }
  const { today } = leaf.data;
  const card = cardsFromInput(daily?.input)[0];
  if (!daily || !card) return <Navigate to="/" replace />;
  const info = cardInfo(card.cardId, card.reversed);
  const a = today.almanac;
  const date = dateLabel(today.date);

  return (
    <Screen where={`Листок · ${date}`}>
      <section className="mt-4 flex shrink-0 items-baseline justify-between">
        <Label>Карта дня</Label>
        <Label>
          {a.weekday_ru}, {date}
        </Label>
      </section>
      <CardArt
        cardId={card.cardId}
        reversed={card.reversed}
        className="mx-auto mt-2 w-[262px] max-w-[70%] animate-[print-in_0.5s_ease-out]"
      />
      <section className="mt-2 shrink-0">
        <div className="flex items-baseline justify-between">
          <Label>
            {info.roman ? `${info.roman} · ` : ''}
            {card.reversed ? S.reading.reversed : S.reading.upright}
          </Label>
          <Tag>каждый день</Tag>
        </div>
        <h1 className="title">{info.name}</h1>
        {info.keywords.length > 0 && (
          <p className="voice mt-0.5 text-grey">{info.keywords.slice(0, 3).join(' · ')}</p>
        )}
      </section>
      <section className="mt-4 shrink-0 border-t border-ink pt-3.5">
        <Label>О чём этот день</Label>
        <div className="reading mt-2 flex flex-col gap-2.5">
          {daily.output?.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </section>
      {daily.output?.advice && (
        <Inset label={S.reading.label_advice} tone="voice" className="mt-5">
          <p>{daily.output.advice}</p>
        </Inset>
      )}
      <section className="mt-[22px] flex shrink-0 flex-col gap-2.5 pb-2">
        <Button onClick={() => void navigate(ASK_PATH)}>{S.onboarding.gift_cta}</Button>
        <Button variant="secondary" onClick={() => share.open(daily.id, 'daily_card')}>
          Листок в сторис
        </Button>
        <p className="note text-center">Завтра будет новый листок и новая карта.</p>
      </section>
      {share.elements}
    </Screen>
  );
}
