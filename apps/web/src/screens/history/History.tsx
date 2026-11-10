import type { Reading } from '@ezokot/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useMe } from '../../app/me';
import { haptic } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CardArt } from '../../components/CardArt';
import { LoadingOrb } from '../../components/LoadingOrb';
import { Screen } from '../../components/Screen';
import { historyDate } from '../../lib/day';
import { cardsFromInput, historyTitle, KIND_LABELS, readingPath } from '../../lib/readings';
import { DAILY_PATH } from '../paths';

export const HISTORY_KEY = ['readings', 'history'] as const;
const PAGE = 20;

/** Значки видов без арта карты (матрица, совместимость). */
const KIND_ICONS: Partial<Record<Reading['kind'], string>> = {
  matrix_portrait: '◉',
  matrix_full: '◉',
  compat_teaser: '♡',
  compat_full: '♡',
  horary: '☾',
};

/** История: прошлые расклады с датой и видом (`GET /readings`, курсор), открытие сохранённого. */
export function History() {
  const me = useMe();
  const navigate = useNavigate();
  const q = useInfiniteQuery({
    queryKey: HISTORY_KEY,
    queryFn: ({ pageParam, signal }) =>
      // Уточнения живут внутри своего расклада, в общей ленте их нет.
      api.listReadings(
        { limit: PAGE, exclude_kind: 'followup', ...(pageParam ? { cursor: pageParam } : {}) },
        signal,
      ),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const now = new Date();

  return (
    <Screen veil="dim">
      <header className="mt-1">
        <div className="caps caps-on-art">все расклады</div>
        <h1 className="title-on-art mt-1 text-[38px]">история</h1>
      </header>

      {q.isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <LoadingOrb label="листаем" />
        </div>
      ) : q.isError ? (
        <div role="alert" className="flex flex-col gap-3.5">
          <Card label="не получилось загрузить">
            <p className="m-0">{q.error.message}</p>
          </Card>
          <Button loading={q.isFetching} onClick={() => void q.refetch()}>
            Попробовать ещё раз
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col gap-3.5">
          <Card label="пока пусто">
            <p className="m-0">
              Здесь будут все твои карты и ответы. Начни с карты дня, она бесплатная.
            </p>
          </Card>
          <Button onClick={() => void navigate(DAILY_PATH)}>Вытянуть карту дня</Button>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {items.map((r) => {
            const card = cardsFromInput(r.input)[0];
            return (
              <li key={r.id}>
                <button
                  type="button"
                  className="paper-card grid w-full cursor-pointer grid-cols-[44px_1fr] items-center gap-3 px-3.5 py-3 text-left text-ink active:scale-[0.99]"
                  onClick={() => {
                    haptic.tap();
                    void navigate(readingPath(r));
                  }}
                >
                  {card ? (
                    <CardArt cardId={card.cardId} reversed={card.reversed} className="w-[44px]" />
                  ) : (
                    <span
                      aria-hidden
                      className="grid size-11 place-items-center rounded-full border border-line text-lg text-gold"
                    >
                      {KIND_ICONS[r.kind] ?? '✦'}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="caps block text-[10px] text-gold-text">
                      {KIND_LABELS[r.kind]} · {historyDate(r.created_at, now, me.data?.tz)}
                    </span>
                    <span className="mt-0.5 block truncate font-display text-[21px] leading-[1.1] font-bold italic">
                      {historyTitle(r)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {q.hasNextPage && (
        <Button
          variant="secondary"
          loading={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          Показать ещё
        </Button>
      )}
    </Screen>
  );
}
