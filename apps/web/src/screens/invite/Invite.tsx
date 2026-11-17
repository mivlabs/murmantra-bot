import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { haptic, shareInvite } from '../../app/telegram';
import { Inset, Label } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { Loading } from '../../components/Loading';
import { Stamp } from '../../components/marks';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { plural, S } from '../../lib/text';

export const REFERRALS_KEY = ['referrals'] as const;

/**
 * «Подарок подруге» (docs/business-processes.md 2.7): расклад на три карты по личной ссылке.
 * Когда подарок откроют и подпишут свой календарь, сервер кладёт расклад в запас обоим.
 */
export function Invite() {
  const toast = useToast();
  const q = useQuery({ queryKey: REFERRALS_KEY, queryFn: ({ signal }) => api.referrals(signal) });

  const send = useMutation({
    mutationFn: async () => {
      const data = q.data;
      if (!data) return null;
      // Prepared-сообщение необязательно: без него обычный диалог «Поделиться».
      const prepared = await api.prepareReferralShare().catch(() => null);
      return shareInvite({
        preparedId: prepared?.prepared_message_id ?? null,
        link: data.link,
        text: data.share_text,
      });
    },
    onSuccess: (res) => {
      if (res === 'shared' || res === 'opened' || res === 'copied') track('gift_sent', {});
      if (res === 'copied') toast.show('Ссылка скопирована. Отправь её в чат.');
      else if (res === 'shared') haptic.success();
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  const copy = async () => {
    if (!q.data) return;
    try {
      await navigator.clipboard.writeText(q.data.link);
      haptic.success();
      toast.show('Ссылка скопирована.');
    } catch {
      toast.show('Не получилось скопировать. Выдели ссылку вручную.', 'error');
    }
  };

  return (
    <Screen where={S.gift.title}>
      <header className="mt-4 shrink-0">
        <Label>Расклад на три карты</Label>
        <h1 className="title mt-1">{S.gift.title}</h1>
        <p className="reading mt-2.5">{S.gift.text}</p>
      </header>

      {q.isPending ? (
        <div className="flex justify-center py-10">
          <Loading label="достаём подарок" />
        </div>
      ) : q.isError ? (
        <Inset label="что случилось" role="alert" className="mt-5">
          <p>{q.error.message}</p>
        </Inset>
      ) : (
        <>
          <section className="mt-5 flex shrink-0 items-center gap-4 border-[1.5px] border-ink bg-field p-4">
            <Stamp name="cards" size={44} />
            <div className="min-w-0 flex-1">
              <Label>Твоя ссылка</Label>
              <p className="mt-1 font-sans text-[13px] leading-[18px] break-all">{q.data.link}</p>
            </div>
          </section>

          <section className="mt-4 flex shrink-0 flex-col gap-2.5">
            <Button loading={send.isPending} onClick={() => send.mutate()}>
              {S.gift.cta}
            </Button>
            <Button variant="secondary" onClick={() => void copy()}>
              Скопировать ссылку
            </Button>
          </section>

          <dl className="mt-6 shrink-0 border-t border-ink">
            <CountRow title="Открыли ссылку" value={q.data.invited} />
            <CountRow title="Расклад вернулся к тебе" value={q.data.rewarded} />
          </dl>
          <p className="note mt-2.5">
            {q.data.rewards_left > 0
              ? `За 30 дней расклад может вернуться к тебе ещё ${q.data.rewards_left} ${plural(q.data.rewards_left, ['раз', 'раза', 'раз'])}.`
              : 'Все расклады за эти 30 дней к тебе уже вернулись. Подарок по ссылке всё равно дойдёт.'}
          </p>
        </>
      )}
    </Screen>
  );
}

function CountRow({ title, value }: { title: string; value: number }) {
  return (
    <div className="flex h-[46px] items-baseline gap-2 border-b border-hair pt-3">
      <dt className="font-serif text-[19px] leading-6">{title}</dt>
      <span aria-hidden className="leader" />
      <dd className="m-0 font-serif text-[21px] leading-6 font-bold tabular-nums">{value}</dd>
    </div>
  );
}
