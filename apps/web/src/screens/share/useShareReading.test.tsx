// @vitest-environment jsdom
import type { ShareResponse } from '@ezokot/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { domAnimation, LazyMotion } from 'framer-motion';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { ToastProvider } from '../../components/Toast';
import { useShareReading } from './useShareReading';

const SHARE: ShareResponse = {
  image_url: 'https://murmantra.test/share/abc-xyz.png',
  text: 'карта дня · Звезда',
  widget_link: { url: 'https://t.me/ezokot_bot/app?startapp=ref_abc', name: 'Задать вопрос' },
  prepared_message_id: 'prep-1',
};

const api = vi.hoisted(() => ({ share: vi.fn() }));
vi.mock('../../api/client', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../api/client')>();
  return { ...orig, api };
});

const tg = vi.hoisted(() => ({
  shareToStory: vi.fn(),
  shareInvite: vi.fn(),
  saveImage: vi.fn(),
}));
vi.mock('../../app/telegram', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../app/telegram')>();
  return { ...orig, ...tg };
});

const tracked = vi.hoisted(() => [] as { name: string; props: unknown }[]);
vi.mock('../../lib/analytics', () => ({
  track: (name: string, props: unknown) => tracked.push({ name, props }),
}));

function Harness() {
  const share = useShareReading();
  return (
    <>
      <button type="button" onClick={() => share.open('r1', 'daily_card')}>
        В сторис
      </button>
      <button type="button" onClick={() => share.open('r2', 'tarot3')}>
        Второй
      </button>
      {share.elements}
    </>
  );
}

function renderHarness() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LazyMotion features={domAnimation} strict>
        <ToastProvider>
          <Harness />
        </ToastProvider>
      </LazyMotion>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.share.mockReset();
  tg.shareToStory.mockReset();
  tg.shareInvite.mockReset();
  tg.saveImage.mockReset();
  tracked.length = 0;
});
afterEach(cleanup);

describe('useShareReading', () => {
  it('показывает карточку и отдаёт её в редактор сторис с подписью и виджет-ссылкой', async () => {
    api.share.mockResolvedValue(SHARE);
    tg.shareToStory.mockResolvedValue('opened');
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByRole('button', { name: 'В сторис' }));
    const img = await screen.findByRole('img', { name: SHARE.text });
    expect(img.getAttribute('src')).toBe(SHARE.image_url);
    expect(api.share).toHaveBeenCalledWith('r1');

    await user.click(screen.getByRole('button', { name: 'Поделиться в сторис' }));
    expect(tg.shareToStory).toHaveBeenCalledWith({
      imageUrl: SHARE.image_url,
      text: SHARE.text,
      widgetLink: SHARE.widget_link,
    });
    expect(tracked).toContainEqual({
      name: 'share_story',
      props: { kind: 'daily_card', result: 'opened' },
    });
  });

  it('«Отправить подруге» через prepared-сообщение, «Сохранить» через downloadFile', async () => {
    api.share.mockResolvedValue(SHARE);
    tg.shareInvite.mockResolvedValue('cancelled');
    tg.saveImage.mockResolvedValue('requested');
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByRole('button', { name: 'В сторис' }));
    await user.click(await screen.findByRole('button', { name: 'Отправить подруге' }));
    expect(tg.shareInvite).toHaveBeenCalledWith({
      preparedId: 'prep-1',
      link: SHARE.image_url,
      text: `${SHARE.text} · ${SHARE.widget_link.url}`,
    });
    expect(tracked).toContainEqual({
      name: 'share_message',
      props: { kind: 'daily_card', result: 'cancelled' },
    });
    await user.click(screen.getByRole('button', { name: 'Сохранить картинку' }));
    expect(tg.saveImage).toHaveBeenCalledWith(SHARE.image_url, 'murmantra.png');
  });

  it('старый клиент: картинка открывается, подсказка сохранить вручную', async () => {
    api.share.mockResolvedValue(SHARE);
    tg.shareToStory.mockResolvedValue('fallback');
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByRole('button', { name: 'В сторис' }));
    await user.click(await screen.findByRole('button', { name: 'Поделиться в сторис' }));
    expect(await screen.findByText(/сохрани её и выложи в сторис/)).toBeTruthy();
  });

  it('ошибка сервера: текст и повтор', async () => {
    api.share
      .mockRejectedValueOnce(new ApiRequestError(409, 'conflict', 'Расклад ещё не готов'))
      .mockResolvedValueOnce(SHARE);
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByRole('button', { name: 'В сторис' }));
    expect(await screen.findByText('Расклад ещё не готов')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Попробовать ещё раз' }));
    await waitFor(() => expect(screen.getByRole('img', { name: SHARE.text })).toBeTruthy());
    expect(api.share).toHaveBeenCalledTimes(2);
  });

  it('действие идёт: двойной тап не зовёт Telegram дважды, остальные кнопки неактивны', async () => {
    api.share.mockResolvedValue(SHARE);
    let finish!: (v: string) => void;
    tg.shareInvite.mockReturnValue(new Promise((r) => (finish = r)));
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByRole('button', { name: 'В сторис' }));
    const friend = await screen.findByRole('button', { name: 'Отправить подруге' });
    await user.click(friend);
    await user.click(friend);
    expect(tg.shareInvite).toHaveBeenCalledTimes(1);
    const story = screen.getByRole('button', { name: 'Поделиться в сторис' });
    expect((story as HTMLButtonElement).disabled).toBe(true);
    await user.click(story);
    expect(tg.shareToStory).not.toHaveBeenCalled();

    finish('cancelled');
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Поделиться в сторис' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });

  it('ошибка прошлого reading не показывается на другом', async () => {
    api.share
      .mockRejectedValueOnce(new ApiRequestError(409, 'conflict', 'Расклад ещё не готов'))
      .mockResolvedValueOnce(SHARE);
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByRole('button', { name: 'В сторис' }));
    expect(await screen.findByText('Расклад ещё не готов')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Второй' }));
    await waitFor(() => expect(screen.getByRole('img', { name: SHARE.text })).toBeTruthy());
    expect(screen.queryByText('Расклад ещё не готов')).toBeNull();
    expect(api.share).toHaveBeenLastCalledWith('r2');
  });
});
