import type { CompatPair, Reading } from '@ezokot/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api, ApiRequestError } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { haptic } from '../../app/telegram';
import { Inset, Label, Notice } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { LoadingFill } from '../../components/Loading';
import { Tag } from '../../components/marks';
import { PaywallSheet } from '../../components/PaywallSheet';
import { ReadingSections } from '../../components/ReadingSections';
import { NavBottom, Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { COMPAT_PATH, pairTitle } from '../../lib/compat';
import { S } from '../../lib/text';
import { useShareReading } from '../share/useShareReading';
import { COMPAT_PAIRS_KEY } from './Compat';

export const pairKey = (pairId: string) => ['compat', 'pair', pairId] as const;

const BACK = { to: COMPAT_PATH, label: 'К парам' };

/**
 * Экран пары (docs/business-processes.md 2.6 п. 3–4): короткий вывод бесплатно в обоих
 * календарях, под ним «Полный разбор». Полный разбор один на пару: если его уже открыл второй
 * человек, он сразу здесь, без оплаты. Цена и наличие в запасе приходят с сервера (`offer`).
 */
export function Pair() {
  const { pairId = '' } = useParams();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: pairKey(pairId),
    queryFn: ({ signal }) => api.compatPair(pairId, signal),
    enabled: pairId !== '',
  });

  if (q.isPending) {
    return (
      <Screen where={S.compat.title} back={BACK}>
        <LoadingFill label="считаем пару" />
      </Screen>
    );
  }
  if (q.isError) {
    const notFound = q.error instanceof ApiRequestError && q.error.status === 404;
    return (
      <Screen where={S.compat.title} back={BACK}>
        <Notice
          alert
          title={notFound ? 'Пара не найдена' : 'Не получилось'}
          label="что случилось"
          actions={
            <>
              {!notFound && <Button onClick={() => void q.refetch()}>Попробовать ещё раз</Button>}
              <Button variant="secondary" onClick={() => void navigate(COMPAT_PATH)}>
                К совместимости
              </Button>
            </>
          }
        >
          <p>
            {notFound
              ? 'Эта пара недоступна. Проверь ссылку или посчитай совместимость заново.'
              : q.error.message}
          </p>
        </Notice>
      </Screen>
    );
  }
  return <PairView pair={q.data} />;
}

function PairView({ pair }: { pair: CompatPair }) {
  const toast = useToast();
  const share = useShareReading();
  const qc = useQueryClient();
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  // Только что купленный полный разбор: показываем сразу, не дожидаясь перезапроса пары.
  const [bought, setBought] = useState<Reading | null>(null);
  const full = bought ?? pair.full;
  const teaser = useLiveReading(pair.teaser);
  const fullLive = useLiveReading(full && full.status !== 'failed' ? full : null);
  const teaserDone = teaser.reading?.status === 'done';

  useEffect(() => {
    if (teaserDone)
      track('free_result_viewed', { kind: 'compat_teaser' }, `compat:${pair.pair_id}`);
  }, [teaserDone, pair.pair_id]);

  const open = async () => {
    const out = await paid.run(
      { kind: 'compat_full', pair_id: pair.pair_id },
      { confirm: paywall.confirm },
    );
    if (!out) return;
    if (out.status === 'created') {
      haptic.heavy();
      setBought(out.reading);
      void qc.invalidateQueries({ queryKey: COMPAT_PAIRS_KEY });
    } else if (out.status === 'error') {
      toast.show(out.error instanceof Error ? out.error.message : S.errors.generic, 'error');
    }
  };

  const fullOpen = full !== null && full.status !== 'failed';
  // Делимся полным разбором, если он готов, иначе коротким: картинка у пары одна на двоих.
  const shareTarget =
    fullOpen && fullLive.reading?.output
      ? fullLive.reading
      : teaserDone && teaser.reading?.output
        ? teaser.reading
        : null;

  return (
    <Screen
      where={S.compat.title}
      back={BACK}
      footer={
        <NavBottom
          items={[
            ...(shareTarget
              ? [
                  {
                    label: S.reading.share,
                    onClick: () => share.open(shareTarget.id, shareTarget.kind),
                  },
                ]
              : []),
            { label: S.reading.back_to_leaf, to: '/' },
          ]}
        />
      }
    >
      <header className="mt-4 shrink-0">
        <Label>По двум датам рождения</Label>
        <h1 className="title mt-1">{pairTitle(pair.partner_name)}</h1>
      </header>

      {pair.teaser ? (
        <ReadingSections
          output={teaser.reading?.output}
          text={teaser.text}
          streaming={teaser.streaming}
          bodyLabel={S.compat.teaser_label}
          waitingLabel="Считаем пару"
          showQuote={!fullOpen}
        />
      ) : (
        <Inset label={S.compat.teaser_label} className="mt-5">
          <p>{S.compat.waiting}</p>
        </Inset>
      )}

      {fullOpen ? (
        <>
          <div className="mt-6 shrink-0">
            <Tag tone="blue">{pair.mode === 'link' ? 'открыт в обоих календарях' : 'открыт'}</Tag>
          </div>
          <ReadingSections
            output={fullLive.reading?.output}
            text={fullLive.text}
            streaming={fullLive.streaming}
            bodyLabel="Полный разбор"
            waitingLabel="Пишем разбор"
          />
          {fullLive.failed && (
            <Inset label="что случилось" role="alert" className="mt-5">
              <p>{fullLive.error?.message ?? S.errors.reading_failed}</p>
            </Inset>
          )}
        </>
      ) : (
        teaserDone && (
          <section className="mt-[22px] flex shrink-0 flex-col gap-2.5">
            <Button
              loading={paid.busy}
              price={pair.offer.has_credit ? S.ladder.from_stock : pair.offer.stars}
              onClick={() => void open()}
            >
              Полный разбор
            </Button>
            <p className="note text-center">
              {pair.mode === 'link'
                ? S.compat.full_note_pair
                : 'Отношения, деньги и быт, общий урок пары.'}
            </p>
          </section>
        )
      )}
      {share.elements}

      <PaywallSheet
        {...paywall.sheet}
        note={
          pair.mode === 'link'
            ? `Отношения, деньги и быт, общий урок. ${S.compat.full_note_pair}`
            : 'Отношения, деньги и быт, общий урок пары.'
        }
      />
    </Screen>
  );
}
