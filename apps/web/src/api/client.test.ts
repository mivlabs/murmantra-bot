import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, createApiClient, parseApiError } from './client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('parseApiError', () => {
  it('разбирает {error} и кладёт соседние поля в extra', () => {
    const err = parseApiError(402, {
      error: { code: 'payment_required', message: 'Нужна оплата' },
      sku: 'tarot3',
      invoice_url: 'https://t.me/invoice/abc',
    });
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err.status).toBe(402);
    expect(err.code).toBe('payment_required');
    expect(err.message).toBe('Нужна оплата');
    expect(err.extra).toEqual({ sku: 'tarot3', invoice_url: 'https://t.me/invoice/abc' });
  });
  it.each([undefined, 'oops', { error: 'x' }, { error: { code: 1 } }])(
    'не тот формат (%j) → bad_response',
    (body) => expect(parseApiError(500, body).code).toBe('bad_response'),
  );
});

describe('createApiClient', () => {
  it('шлёт Authorization: tma <initData> и JSON', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json(200, { id: 1 }));
    const api = createApiClient({ fetch, getInitData: () => 'query_id=1&hash=abc' });
    await expect(api.post('/me/onboarding', { display_name: 'Маша' })).resolves.toEqual({ id: 1 });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/me/onboarding');
    const h = new Headers(init?.headers);
    expect(h.get('Authorization')).toBe('tma query_id=1&hash=abc');
    expect(h.get('Content-Type')).toBe('application/json');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"display_name":"Маша"}');
  });

  it('nearestCity: POST с округлёнными координатами в теле, не в URL', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json(200, { city: null }));
    await expect(createApiClient({ fetch }).nearestCity(55.891234, 37.444999)).resolves.toEqual({
      city: null,
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/cities/nearest');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ lat: 55.89, lon: 37.44 });
  });

  it('без initData (dev вне Telegram) заголовка нет', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json(200, {}));
    await createApiClient({ fetch }).get('/me');
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).has('Authorization')).toBe(false);
  });

  it('HTTP-ошибка → типизированное исключение', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json(422, { error: { code: 'safety_refused', message: 'нет' }, crisis: true }),
    );
    const err = await createApiClient({ fetch })
      .post('/questions', { text: '...' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 422, code: 'safety_refused', extra: { crisis: true } });
  });

  it('сеть упала → code network', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(createApiClient({ fetch }).me()).rejects.toMatchObject({ code: 'network' });
  });

  it('не-JSON в ответе → bad_response', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response('<html>', { status: 502 }),
    );
    await expect(createApiClient({ fetch }).me()).rejects.toMatchObject({
      status: 502,
      code: 'bad_response',
    });
  });
});
