import type { ShareResponse } from '@ezokot/contracts';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../../api/client';
import { haptic, saveImage, shareInvite, shareToStory } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Loading } from '../../components/Loading';
import { Sheet } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';

type Action = 'story' | 'friend' | 'save';

interface Target {
  readingId: string;
  /** Вид reading для событий (без текстов и имён). */
  kind: string;
}

/**
 * «Поделиться»: шторка с готовой карточкой 9:16 и тремя действиями. Картинку рисует сервер
 * (`POST /share/:reading_id`, кэш), клиент её только показывает и отдаёт Telegram:
 * «В сторис» (`shareStory`, 7.8+), «Отправить подруге» (`shareMessage`, 8.0+, иначе
 * `t.me/share/url`), «Сохранить картинку» (`downloadFile`, 8.0+, иначе открываем картинку).
 */
export function useShareReading() {
  const toast = useToast();
  const [target, setTarget] = useState<Target | null>(null);
  // Идёт действие (сторис, подруге, сохранить): остальные кнопки неактивны, двойной тап не
  // открывает второе окно Telegram. Ref на случай двух тапов до перерисовки.
  const [action, setAction] = useState<Action | null>(null);
  const actionRef = useRef<Action | null>(null);

  const card = useMutation({
    mutationFn: (readingId: string) => api.share(readingId),
  });

  const open = (readingId: string, kind: string) => {
    haptic.tap();
    setTarget({ readingId, kind });
    if (card.data && card.variables === readingId) return;
    card.mutate(readingId);
  };
  const close = () => setTarget(null);

  // Данные и ошибка только для текущего reading: ответ по прошлому не показываем.
  const current = target !== null && card.variables === target.readingId;
  const data = current ? card.data : undefined;
  const failed = current && card.isError ? card.error : null;

  const run = async (a: Action, fn: () => Promise<void>) => {
    if (actionRef.current) return;
    actionRef.current = a;
    setAction(a);
    try {
      await fn();
    } finally {
      actionRef.current = null;
      setAction(null);
    }
  };

  const toStory = async (d: ShareResponse, kind: string) => {
    const res = await shareToStory({
      imageUrl: d.image_url,
      text: d.text,
      widgetLink: d.widget_link,
    });
    track('share_story', { kind, result: res });
    if (res === 'fallback') toast.show('Картинка открылась. Сохрани её и выложи в сторис.');
    else if (res === 'unsupported')
      toast.show('Здесь сторис не открыть. Сохрани картинку.', 'error');
    else close();
  };

  const toFriend = async (d: ShareResponse, kind: string) => {
    const res = await shareInvite({
      preparedId: d.prepared_message_id,
      link: d.image_url,
      text: `${d.text} · ${d.widget_link.url}`,
    });
    track('share_message', { kind, result: res });
    if (res === 'copied') toast.show('Ссылка на картинку скопирована.');
    else if (res === 'unsupported') toast.show('Не получилось поделиться.', 'error');
    else if (res === 'shared') {
      haptic.success();
      close();
    }
  };

  const save = async (d: ShareResponse) => {
    const res = await saveImage(d.image_url, 'murmantra.png');
    if (res === 'opened') toast.show('Картинка открылась. Сохрани её долгим нажатием.');
    else if (res === 'unsupported') toast.show('Не получилось сохранить.', 'error');
  };

  const elements = (
    <Sheet open={target !== null} onClose={close} label="Поделиться" title="Карточка для сторис">
      {failed ? (
        <div className="mt-4 flex flex-col gap-2.5">
          <p className="reading">{failed.message}</p>
          <Button variant="secondary" onClick={() => target && card.mutate(target.readingId)}>
            Попробовать ещё раз
          </Button>
        </div>
      ) : !data || !target ? (
        <div className="flex justify-center py-10">
          <Loading label="печатаем карточку" />
        </div>
      ) : (
        <>
          <div className="mt-4 flex justify-center">
            <img
              src={data.image_url}
              alt={data.text}
              width={1080}
              height={1920}
              className="aspect-[9/16] h-auto w-[38%] max-w-[180px] border border-ink object-cover"
            />
          </div>
          <Button
            className="mt-4"
            loading={action === 'story'}
            disabled={action !== null}
            onClick={() => void run('story', () => toStory(data, target.kind))}
          >
            Поделиться в сторис
          </Button>
          <Button
            variant="secondary"
            className="mt-2.5"
            loading={action === 'friend'}
            disabled={action !== null}
            onClick={() => void run('friend', () => toFriend(data, target.kind))}
          >
            Отправить подруге
          </Button>
          <Button
            variant="text"
            loading={action === 'save'}
            disabled={action !== null}
            onClick={() => void run('save', () => save(data))}
          >
            Сохранить картинку
          </Button>
        </>
      )}
    </Sheet>
  );

  return { open, busy: card.isPending, elements };
}
