import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { haptic, shareInvite } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingOrb } from '../../components/LoadingOrb';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';

export const REFERRALS_KEY = ['referrals'] as const;

/**
 * «Пригласи подругу» (docs/business-processes.md 2.7): своя реферальная ссылка, кнопка
 * «Поделиться» и счётчик. Подарок обеим (расклад «Три карты») начисляет сервер, когда подруга
 * впервые зайдёт и введёт дату рождения.
 */
export function Invite() {
  const toast = useToast();
  const q = useQuery({ queryKey: REFERRALS_KEY, queryFn: ({ signal }) => api.referrals(signal) });

  const share = useMutation({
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
      track('referral_link_shared');
      if (res === 'copied') toast.show('Ссылка скопирована, отправь её подруге');
      else if (res === 'shared') haptic.success();
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  const copy = async () => {
    if (!q.data) return;
    try {
      await navigator.clipboard.writeText(q.data.link);
      haptic.success();
      toast.show('Ссылка скопирована');
    } catch {
      toast.show('Не получилось скопировать, выдели ссылку вручную', 'error');
    }
  };

  return (
    <Screen veil="dim">
      <header className="mt-2">
        <div className="caps caps-on-art">подарок за подругу</div>
        <h1 className="title-on-art mt-1 text-[38px]">пригласи подругу</h1>
      </header>

      <Card label="как это работает">
        <p className="m-0">
          Отправь ссылку подруге. Когда она впервые зайдёт и введёт дату рождения, вы обе получите
          расклад «Три карты» в подарок.
        </p>
      </Card>

      {q.isPending ? (
        <div className="flex justify-center py-6">
          <LoadingOrb label="ищем ссылку" />
        </div>
      ) : q.isError ? (
        <Card label="что случилось">
          <p className="m-0">{q.error.message}</p>
        </Card>
      ) : (
        <>
          <Card variant="solid" label="твоя ссылка" className="flex flex-col gap-2.5">
            <p className="m-0 font-mono text-[13px] break-all text-ink">{q.data.link}</p>
            <Button variant="secondary" onClick={() => void copy()}>
              Скопировать
            </Button>
          </Card>

          <Card variant="solid" className="grid grid-cols-2 gap-3 text-center">
            <div>
              <div className="font-display text-[40px] leading-none font-bold text-gold italic">
                {q.data.invited}
              </div>
              <div className="caps mt-1 text-ink-soft">пришли по ссылке</div>
            </div>
            <div>
              <div className="font-display text-[40px] leading-none font-bold text-gold italic">
                {q.data.rewarded}
              </div>
              <div className="caps mt-1 text-ink-soft">получили подарок</div>
            </div>
          </Card>

          <Button size="lg" loading={share.isPending} onClick={() => share.mutate()}>
            Поделиться ссылкой ✦
          </Button>
          <p className="caps caps-on-art m-0 text-center text-[10.5px]">
            {q.data.rewards_left > 0
              ? `подарков за подруг в этом месяце: ещё ${q.data.rewards_left}`
              : 'твои подарки на этот месяц закончились, подруга свой получит всё равно'}
          </p>
        </>
      )}
    </Screen>
  );
}
