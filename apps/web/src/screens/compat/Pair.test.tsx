// @vitest-environment jsdom
import type { CompatPair, Reading } from '@ezokot/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { domAnimation, LazyMotion } from 'framer-motion';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../components/Toast';
import { PAIR_PATH, pairPath } from '../../lib/compat';
import { Pair } from './Pair';

const PAIR_ID = '0b9e3f7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const reading = (kind: Reading['kind'], title: string): Reading => ({
  id:
    kind === 'compat_teaser'
      ? '00000000-0000-4000-8000-0000000000a1'
      : '00000000-0000-4000-8000-0000000000a2',
  kind,
  status: 'done',
  source: kind === 'compat_teaser' ? 'free' : 'credit',
  question_id: null,
  parent_id: null,
  pair_id: PAIR_ID,
  input: {},
  output: { title, paragraphs: [`${title}: текст.`], advice: 'Совет.', quote: 'Цитата.' },
  is_fallback: false,
  created_at: '2026-11-10T10:00:00Z',
  completed_at: '2026-11-10T10:00:10Z',
});

const basePair = (over: Partial<CompatPair> = {}): CompatPair => ({
  pair_id: PAIR_ID,
  role: 'partner',
  mode: 'link',
  partner_name: 'Маша',
  teaser: reading('compat_teaser', 'Тизер пары'),
  full: null,
  full_open: false,
  offer: { sku: 'compat_full', stars: 75, has_credit: false },
  created_at: '2026-11-10T10:00:00Z',
  ...over,
});

const api = vi.hoisted(() => ({
  compatPair: vi.fn(),
  createReading: vi.fn(),
  createOrder: vi.fn(),
  me: vi.fn(),
}));

vi.mock('../../api/client', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../api/client')>();
  return { ...orig, api };
});

function renderPair() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LazyMotion features={domAnimation} strict>
        <ToastProvider>
          <MemoryRouter initialEntries={[pairPath(PAIR_ID)]}>
            <Routes>
              <Route path={PAIR_PATH} element={<Pair />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </LazyMotion>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.me.mockResolvedValue({ balances: {} });
});
afterEach(cleanup);

describe('экран пары', () => {
  it('тизер и кнопка полного разбора с ценой с сервера', async () => {
    api.compatPair.mockResolvedValue(basePair());
    renderPair();
    expect(await screen.findByText('ты и маша')).toBeTruthy();
    expect(screen.getAllByText('Тизер пары: текст.').length).toBeGreaterThan(0);
    const btn = screen.getByRole('button', { name: /Открыть полный разбор/ });
    expect(btn.textContent).toContain('75');
  });

  it('полный разбор уже открыт второй участницей: показан без кнопки оплаты', async () => {
    api.compatPair.mockResolvedValue(
      basePair({ full: reading('compat_full', 'Полный разбор'), full_open: true }),
    );
    renderPair();
    expect((await screen.findAllByText('Полный разбор: текст.')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Открыть полный разбор/ })).toBeNull();
  });

  it('есть кредит: «Открыть» создаёт compat_full по pair_id без шторки оплаты', async () => {
    api.compatPair.mockResolvedValue(
      basePair({ offer: { sku: 'compat_full', stars: 75, has_credit: true } }),
    );
    api.createReading.mockResolvedValue({ reading: reading('compat_full', 'Купленный разбор') });
    renderPair();
    await userEvent.click(await screen.findByRole('button', { name: /Открыть полный разбор/ }));
    expect((await screen.findAllByText('Купленный разбор: текст.')).length).toBeGreaterThan(0);
    expect(api.createReading).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'compat_full', pair_id: PAIR_ID }),
    );
  });

  it('чужая пара: понятный 404', async () => {
    const { ApiRequestError } = await import('../../api/client');
    api.compatPair.mockRejectedValue(new ApiRequestError(404, 'not_found', 'Не нашла такую пару'));
    renderPair();
    expect(await screen.findByText('пара не найдена')).toBeTruthy();
  });
});
