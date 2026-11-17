import type { Leaf } from '@ezokot/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useLeaf } from '../../app/leaf';
import { useMe } from '../../app/me';
import { Label, Notice } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { CardArt, cardInfo } from '../../components/CardArt';
import { QuestionRow } from '../../components/Leaf';
import { LoadingFill } from '../../components/Loading';
import { Screen } from '../../components/Screen';
import { cx } from '../../lib/cx';
import { cardsFromInput } from '../../lib/readings';
import { S } from '../../lib/text';

export const HISTORY_KEY = ['leaves', 'history'] as const;
const PAGE = 14;

/**
 * История: оторванные листки стопкой, новые сверху (`GET /leaves`, курсор по дате). У каждого
 * число, карта дня и вопросы этого дня; тап открывает оборот с сохранённым ответом.
 */
export function History() {
  const navigate = useNavigate();
  const q = useInfiniteQuery({
    queryKey: HISTORY_KEY,
    queryFn: ({ pageParam, signal }) =>
      api.leaves({ limit: PAGE, ...(pageParam ? { before: pageParam } : {}) }, signal),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.next_before ?? undefined,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  // Сегодняшний листок сервер в `/leaves` не отдаёт (там только прошлые дни): оторванный
  // сегодня кладём сверху стопки сами.
  const me = useMe();
  const today = useLeaf(me.data?.tz).data?.today;
  const past = q.data?.pages.flatMap((p) => p.items) ?? [];
  const leaves = today?.daily && !past.some((l) => l.date === today.date) ? [today, ...past] : past;

  return (
    <Screen where={S.history.title}>
      <header className="mt-4 shrink-0">
        <Label>Оторванные листки</Label>
        <h1 className="title mt-1">{S.history.title}</h1>
      </header>

      {q.isPending ? (
        <LoadingFill label="листаем календарь" />
      ) : q.isError ? (
        <Notice
          alert
          label="что случилось"
          actions={
            <Button loading={q.isFetching} onClick={() => void q.refetch()}>
              Попробовать ещё раз
            </Button>
          }
        >
          <p>{q.error.message}</p>
        </Notice>
      ) : leaves.length === 0 ? (
        <Notice
          actions={<Button onClick={() => void navigate('/')}>{S.reading.back_to_leaf}</Button>}
        >
          <p>{S.history.empty}</p>
        </Notice>
      ) : (
        <ol className="mt-4 list-none p-0">
          {leaves.map((leaf) => (
            <LeafItem key={leaf.date} leaf={leaf} />
          ))}
        </ol>
      )}

      {q.hasNextPage && (
        <Button
          variant="secondary"
          className="mt-4"
          loading={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          Показать ещё
        </Button>
      )}
    </Screen>
  );
}

/** Листок в стопке: число и день недели слева, карта дня справа, под ними вопросы дня. */
function LeafItem({ leaf }: { leaf: Leaf }) {
  const navigate = useNavigate();
  const a = leaf.almanac;
  const card = cardsFromInput(leaf.daily?.input)[0];
  const info = card ? cardInfo(card.cardId) : null;
  const head = (
    <>
      <span
        className={cx(
          'w-[64px] shrink-0 font-serif text-[52px] leading-[52px] font-bold tracking-[-0.02em]',
          a.red && 'text-red',
        )}
      >
        {a.day}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('label block', a.red && 'text-red-text!')}>
          {a.month_ru} · {a.weekday_ru}
        </span>
        <span className="mt-0.5 block truncate font-serif text-[21px] leading-[26px]">
          {info ? info.name : S.history.not_torn}
        </span>
        {info && (
          <span className="block font-serif text-[13px] leading-[17px] text-grey italic">
            {info.roman ? `${info.roman} · ` : ''}
            {card?.reversed ? S.reading.reversed : S.reading.upright}
          </span>
        )}
      </span>
      {card && (
        <CardArt
          cardId={card.cardId}
          reversed={card.reversed}
          alt=""
          className="w-[44px] shrink-0"
        />
      )}
    </>
  );
  const cls = 'flex items-center gap-3 py-3 text-ink no-underline';
  return (
    <li className="border-t border-ink first:border-t-[1.5px]">
      {leaf.daily ? (
        <Link to={`/readings/${leaf.daily.id}`} className={cx(cls, 'active:opacity-60')}>
          {head}
        </Link>
      ) : (
        <div className={cls}>{head}</div>
      )}
      {leaf.questions.length > 0 && (
        <div className="border-t border-hair pb-1.5">
          {leaf.questions.map((qn) => (
            <QuestionRow
              key={qn.reading_id}
              q={qn}
              onClick={() => void navigate(`/readings/${qn.reading_id}`)}
            />
          ))}
        </div>
      )}
    </li>
  );
}
