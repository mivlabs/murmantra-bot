import type { CompatPair, Reading } from '@ezokot/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api, ApiRequestError } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { haptic } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingOrb } from '../../components/LoadingOrb';
import { PaywallSheet } from '../../components/PaywallSheet';
import { PriceTag } from '../../components/PriceTag';
import { ReadingSections } from '../../components/ReadingSections';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { COMPAT_PATH, pairTitle } from '../../lib/compat';
import { COMPAT_PAIRS_KEY } from './Compat';
import { useShareReading } from '../share/useShareReading';

export const pairKey = (pairId: string) => ['compat', 'pair', pairId] as const;

/**
 * Экран пары (docs/business-processes.md 2.6 п. 3–4): бесплатный тизер у обеих, под ним
 * «Открыть полный разбор». Полный разбор один на пару: если его уже открыла вторая, он сразу
 * здесь, без оплаты. Цена и наличие кредита приходят с сервера (`offer`).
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
      <Screen veil="dim">
        <div className="flex flex-1 items-center justify-center">
          <LoadingOrb label="считаем пару" />
        </div>
      </Screen>
    );
  }
  if (q.isError) {
    const notFound = q.error instanceof ApiRequestError && q.error.status === 404;
    return (
      <Screen veil="dim">
        <div role="alert" className="flex flex-1 flex-col justify-center gap-3.5">
          <h1 className="title-on-art text-[38px]">
            {notFound ? 'пара не найдена' : 'не получилось'}
          </h1>
          <Card label="что случилось">
            <p className="m-0">
              {notFound
                ? 'Эта пара недоступна. Проверь ссылку или посчитай совместимость заново.'
                : q.error.message}
            </p>
          </Card>
          {!notFound && <Button onClick={() => void q.refetch()}>Попробовать ещё раз</Button>}
          <Button variant="secondary" onClick={() => void navigate(COMPAT_PATH)}>
            К совместимости
          </Button>
        </div>
      </Screen>
    );
  }
  return <PairView pair={q.data} />;
}

function PairView({ pair }: { pair: CompatPair }) {
  const navigate = useNavigate();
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
      toast.show(
        out.error instanceof Error ? out.error.message : 'Что-то пошло не так, попробуй ещё раз',
        'error',
      );
    }
  };

  const fullOpen = full !== null && full.status !== 'failed';
  // Делимся полным разбором, если он готов, иначе тизером: картинка у reading пары одна на двоих.
  const shareTarget =
    fullOpen && fullLive.reading?.output
      ? fullLive.reading
      : teaserDone && teaser.reading?.output
        ? teaser.reading
        : null;

  return (
    <Screen veil="dim">
      <header className="mt-2">
        <div className="caps caps-on-art">совместимость</div>
        <h1 className="title-on-art mt-1 text-[38px]">{pairTitle(pair.partner_name)}</h1>
      </header>

      {pair.teaser ? (
        <ReadingSections
          output={teaser.reading?.output}
          text={teaser.text}
          streaming={teaser.streaming}
          bodyLabel="ваша пара"
          showQuote={!fullOpen}
        />
      ) : (
        <Card label="ваша пара">
          <p className="m-0">Разбор пары появится, как только у вас обеих будет дата рождения.</p>
        </Card>
      )}

      {fullOpen ? (
        <>
          <div className="caps caps-on-art mt-1">полный разбор · открыт для вас обеих</div>
          <ReadingSections
            output={fullLive.reading?.output}
            text={fullLive.text}
            streaming={fullLive.streaming}
            bodyLabel="полный разбор"
          />
          {fullLive.failed && (
            <Card label="что случилось">
              <p className="m-0">{fullLive.error?.message ?? 'Не получилось, попробуй ещё раз'}</p>
            </Card>
          )}
        </>
      ) : (
        teaserDone && (
          <div className="flex flex-col gap-2.5">
            <Button
              size="lg"
              loading={paid.busy}
              trailing={
                pair.offer.has_credit ? undefined : (
                  <PriceTag stars={pair.offer.stars} tone="rose" className="bg-paper" />
                )
              }
              onClick={() => void open()}
            >
              Открыть полный разбор
            </Button>
            <p className="caps caps-on-art m-0 text-center text-[10.5px]">
              {pair.mode === 'link'
                ? 'откроется сразу для вас обеих'
                : 'отношения, деньги и быт, урок пары'}
            </p>
          </div>
        )
      )}

      {shareTarget && (
        <Button variant="secondary" onClick={() => share.open(shareTarget.id, shareTarget.kind)}>
          В сторис
        </Button>
      )}
      <Button variant="secondary" onClick={() => void navigate('/')}>
        На главную
      </Button>
      {share.elements}

      <PaywallSheet
        {...paywall.sheet}
        note={
          pair.mode === 'link'
            ? 'Полный разбор пары: отношения, деньги и быт, общий урок. Откроется вам обеим.'
            : 'Полный разбор пары: отношения, деньги и быт, общий урок.'
        }
      />
    </Screen>
  );
}
