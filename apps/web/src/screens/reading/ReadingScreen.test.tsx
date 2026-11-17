// @vitest-environment jsdom
import type { Me, Reading } from '@ezokot/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { domAnimation, LazyMotion } from 'framer-motion';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { ToastProvider } from '../../components/Toast';
import { READING_PATH } from '../paths';
import { ReadingScreen } from './ReadingScreen';

const PARENT: Reading = {
  id: '00000000-0000-4000-8000-0000000000aa',
  kind: 'tarot3',
  status: 'done',
  source: 'credit',
  question_id: '00000000-0000-4000-8000-000000000001',
  parent_id: null,
  input: {
    cards: [
      { cardId: 'major-00', reversed: false },
      { cardId: 'major-01', reversed: false },
      { cardId: 'major-02', reversed: false },
    ],
  },
  output: { title: 'Заголовок', paragraphs: ['Текст.'], advice: 'Совет.', quote: 'Цитата.' },
  is_fallback: false,
  created_at: '2026-11-10T10:00:00Z',
  completed_at: '2026-11-10T10:00:10Z',
  question: 'он напишет мне',
};

const ME: Me = {
  id: 1,
  first_name: 'Аня',
  username: null,
  display_name: 'Аня',
  birth_date: '1990-03-14',
  city_id: null,
  tz: 'Europe/Moscow',
  ref_code: 'abc',
  push_enabled: false,
  push_hour: 9,
  address: 'neutral',
  onboarded: true,
  is_admin: false,
  balances: {},
};

const api = vi.hoisted(() => ({
  getReading: vi.fn(),
  me: vi.fn(),
  listReadings: vi.fn(),
  ask: vi.fn(),
  createReading: vi.fn(),
  createOrder: vi.fn(),
}));

vi.mock('../../api/client', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../api/client')>();
  return { ...orig, api };
});

function renderScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LazyMotion features={domAnimation} strict>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/readings/${PARENT.id}`]}>
            <Routes>
              <Route path={READING_PATH} element={<ReadingScreen />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </LazyMotion>
    </QueryClientProvider>,
  );
}

const pricedButtons = () =>
  screen
    .queryAllByRole('button')
    .filter((b) => b.querySelector('[aria-label$="звёзд Telegram"]') !== null);

beforeEach(() => {
  api.getReading.mockResolvedValue({ reading: PARENT });
  api.me.mockResolvedValue(ME);
  api.listReadings.mockResolvedValue({ items: [], next_cursor: null });
  api.ask.mockRejectedValue(
    new ApiRequestError(422, 'safety_refused', 'Давай тут остановимся', {
      refusal: { title: 'Ты не одна', paragraphs: ['Позвони.'], advice: '', quote: '' },
      crisis: true,
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ReadingScreen', () => {
  it('заголовок из нормализованного вопроса с сервера, уточнения только этого расклада', async () => {
    renderScreen();
    expect(await screen.findByRole('heading', { name: '«он напишет мне»' })).toBeTruthy();
    await waitFor(() =>
      expect(api.listReadings).toHaveBeenCalledWith(
        expect.objectContaining({ parent_id: PARENT.id }),
        expect.anything(),
      ),
    );
  });

  it('после кризисного уточнения на экране нет кнопок с ценой', async () => {
    const user = userEvent.setup();
    renderScreen();
    const field = await screen.findByLabelText('Уточнение к раскладу');
    expect(pricedButtons().length).toBeGreaterThan(0);
    await user.type(field, 'мне не хочется жить');
    await user.click(screen.getByRole('button', { name: 'Спросить' }));
    await screen.findByText('Позвони.');
    expect(api.createReading).not.toHaveBeenCalled();
    expect(pricedButtons()).toEqual([]);
    expect(screen.queryByText(/Ступенью выше/i)).toBeNull();
  });
});
