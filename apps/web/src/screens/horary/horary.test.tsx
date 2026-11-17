// @vitest-environment jsdom
import type { Me, Reading, StreamChart } from '@ezokot/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { domAnimation, LazyMotion } from 'framer-motion';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { ChartWheel } from '../../components/ChartWheel';
import { S } from '../../lib/text';
import { ToastProvider } from '../../components/Toast';
import { READING_PATH } from '../paths';
import { ReadingScreen } from '../reading/ReadingScreen';

const QID = '00000000-0000-4000-8000-000000000001';

const WHEEL: StreamChart = {
  moment_utc: '2026-10-29T14:26:00Z',
  city: { id: 524901, name_ru: 'Москва' },
  asc: 200,
  mc: 110,
  cusps: [200, 228, 256, 290, 324, 356, 20, 48, 76, 110, 144, 176],
  planets: [
    // Тройное соединение: глифы должны развестись
    { id: 'sun', lon: 140, sign: 'leo', degree_in_sign: 20, house: 11, retrograde: false },
    { id: 'mercury', lon: 141, sign: 'leo', degree_in_sign: 21, house: 11, retrograde: true },
    { id: 'venus', lon: 142, sign: 'leo', degree_in_sign: 22, house: 11, retrograde: false },
    { id: 'moon', lon: 20, sign: 'aries', degree_in_sign: 20, house: 7, retrograde: false },
    { id: 'mars', lon: 25, sign: 'aries', degree_in_sign: 25, house: 7, retrograde: false },
    {
      id: 'jupiter',
      lon: 260,
      sign: 'sagittarius',
      degree_in_sign: 20,
      house: 3,
      retrograde: false,
    },
    { id: 'saturn', lon: 330, sign: 'pisces', degree_in_sign: 0, house: 5, retrograde: true },
  ],
  aspects: [
    { a: 'venus', b: 'mars', kind: 'trine', orb: 3, applying: true },
    { a: 'moon', b: 'venus', kind: 'trine', orb: 4, applying: true },
    { a: 'sun', b: 'jupiter', kind: 'trine', orb: 1, applying: true },
  ],
  significators: { querent: 'venus', quesited: 'mars', quesited_house: 7 },
  verdict: 'yes',
  radical: true,
};

const HORARY: Reading = {
  id: '00000000-0000-4000-8000-0000000000bb',
  kind: 'horary',
  status: 'done',
  source: 'credit',
  question_id: QID,
  parent_id: null,
  input: {
    wheel: WHEEL,
    judgement: {
      verdict: 'yes',
      timing: { unit: 'days', low: 2, high: 3, text_ru: 'ориентировочно 2–3 дня' },
      testimonies: [
        { id: 'significators', kind: 'neutral', weight: 0, text_ru_short: 'Ты: Венера.', data: {} },
        {
          id: 'perfection',
          kind: 'positive',
          weight: 4,
          text_ru_short: 'Венера и Марс сходятся трином.',
          data: { pair: 'venus-mars' },
        },
      ],
    },
  },
  output: {
    title: 'Скорее да',
    paragraphs: ['Звёзды за.'],
    advice: 'Напиши первой.',
    quote: 'Всё сложится.',
    verdict: 'yes',
    verdict_label: 'Скорее да',
    timing: { unit: 'days', low: 2, high: 3, text_ru: 'ориентировочно 2–3 дня' },
  },
  is_fallback: false,
  created_at: '2026-10-29T14:26:00Z',
  completed_at: '2026-10-29T14:26:20Z',
  question: 'он напишет мне',
};

const TAROT: Reading = {
  ...HORARY,
  id: '00000000-0000-4000-8000-0000000000aa',
  kind: 'tarot3',
  input: { cards: [{ cardId: 'major-00', reversed: false }] },
  output: { title: 'Т', paragraphs: ['Текст.'], advice: 'Совет.', quote: 'Ц.' },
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
  city: null,
};

const api = vi.hoisted(() => ({
  getReading: vi.fn(),
  me: vi.fn(),
  listReadings: vi.fn(),
  createReading: vi.fn(),
  createOrder: vi.fn(),
  cities: vi.fn(),
  nearestCity: vi.fn(),
  patchMe: vi.fn(),
}));

vi.mock('../../api/client', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../api/client')>();
  return { ...orig, api };
});

function renderAt(id: string, state?: unknown) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LazyMotion features={domAnimation} strict>
        <ToastProvider>
          <MemoryRouter initialEntries={[{ pathname: `/readings/${id}`, state }]}>
            <Routes>
              <Route path={READING_PATH} element={<ReadingScreen />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </LazyMotion>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.me.mockResolvedValue(ME);
  api.listReadings.mockResolvedValue({ items: [], next_cursor: null });
  api.getReading.mockImplementation(async (id: string) => ({
    reading: id === HORARY.id ? HORARY : TAROT,
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ChartWheel', () => {
  it('7 планет, сигнификаторы, подсвеченный сходящийся аспект между ними', () => {
    const { container } = render(
      <LazyMotion features={domAnimation} strict>
        <ChartWheel chart={WHEEL} instant />
      </LazyMotion>,
    );
    expect(container.querySelectorAll('[data-planet]')).toHaveLength(7);
    const main = container.querySelectorAll('line[data-main]');
    expect(main).toHaveLength(1);
    // аспект Солнце–Юпитер без сигнификаторов не рисуем: главный сплошной, ещё один пунктиром
    expect(container.querySelectorAll('line[stroke-dasharray]').length).toBe(1);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Венера');
  });
});

describe('экран хорара', () => {
  it('вердикт, срок, свидетельства раскрываются, совет', async () => {
    renderAt(HORARY.id);
    expect(await screen.findByText('Скорее да')).toBeTruthy();
    expect(screen.getByText('Ориентировочно 2–3 дня')).toBeTruthy();
    expect(screen.getByText(/29 окт, 17:26, Москва/)).toBeTruthy();
    expect(screen.queryByText('Венера и Марс сходятся трином.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Почему звёзды так считают/ }));
    expect(screen.getByText('Венера и Марс сходятся трином.')).toBeTruthy();
    expect(screen.getByText('Напиши первой.')).toBeTruthy();
    expect(screen.queryByText(S.limits.same_question)).toBeNull();
  });

  it('повторный вопрос: пояснение, что ответ уже лежит на обороте', async () => {
    renderAt(HORARY.id, { repeat: true });
    expect(await screen.findByText(S.limits.same_question)).toBeTruthy();
  });

  it('за полярным кругом: понятный отказ без колеса', async () => {
    api.getReading.mockResolvedValue({
      reading: {
        ...HORARY,
        status: 'failed',
        output: null,
        input: {
          failure: { code: 'unsupported_latitude', message: 'За полярным кругом не считаем' },
        },
      },
    });
    renderAt(HORARY.id);
    expect(await screen.findByText('За полярным кругом не считаем')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('апселл с таро без города: сначала шторка города, после выбора POST хорара', async () => {
    api.cities.mockResolvedValue({
      items: [
        {
          id: 524901,
          name_ru: 'Москва',
          name_en: 'Moscow',
          country: 'RU',
          admin1_ru: null,
          tz: 'Europe/Moscow',
          population: 1,
        },
      ],
    });
    api.patchMe.mockResolvedValue({ ...ME, city_id: 524901 });
    api.createReading.mockResolvedValue({ reading: HORARY, duplicate: true });
    renderAt(TAROT.id);
    await userEvent.click(await screen.findByRole('button', { name: /Спросить звёзды/ }));
    expect(await screen.findByText('Где ты сейчас?')).toBeTruthy();
    expect(api.createReading).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Город'), 'моск');
    await userEvent.click(await screen.findByRole('button', { name: /Москва/ }));
    expect(api.patchMe).toHaveBeenCalledWith({ city_id: 524901 });
    await waitFor(() =>
      expect(api.createReading).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'horary', question_id: QID }),
      ),
    );
    // дубль: открылся прошлый ответ с пояснением
    expect(await screen.findByText(S.limits.same_question)).toBeTruthy();
  });

  it('409 city_required: открывается выбор города', async () => {
    api.me.mockResolvedValue({ ...ME, city_id: 524901 });
    api.createReading.mockRejectedValue(new ApiRequestError(409, 'city_required', 'Нужен город'));
    renderAt(TAROT.id);
    const btn = await screen.findByRole('button', { name: /Спросить звёзды/ });
    await waitFor(() => expect(api.me).toHaveBeenCalled());
    await userEvent.click(btn);
    expect(await screen.findByText('Где ты сейчас?')).toBeTruthy();
  });
});
