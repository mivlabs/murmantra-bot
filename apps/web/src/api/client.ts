import type {
  AuthResponse,
  CitiesResponse,
  CompatInviteResponse,
  CompatManualRequest,
  CompatManualResponse,
  CompatPair,
  CompatPairsResponse,
  OnboardingResponse,
  ReferralShareResponse,
  ReferralsResponse,
  CreateOrderResponse,
  CreateReadingRequest,
  DailyResponse,
  ErrorCode,
  LeafResponse,
  LeavesResponse,
  Me,
  NearestCityRequest,
  NatalChartResponse,
  NatalRequest,
  NearestCityResponse,
  OnboardingRequest,
  PatchMeRequest,
  QuestionResponse,
  ReadingKind,
  ReadingResponse,
  ReadingsPage,
  ShareResponse,
  SkuId,
} from '@ezokot/contracts';
import { initDataRaw } from '../app/telegram';

/** Коды ошибок API плюс клиентские: сеть недоступна, ответ не в формате `{error}`. */
export type ClientErrorCode = ErrorCode | 'network' | 'bad_response';

/**
 * Ошибка API в формате `{error: {code, message}}` (docs/architecture.md, раздел 4).
 * Поля рядом с `error` лежат в `extra`: у 402 это `sku` и `invoice_url`, у 422 `refusal` и `crisis`.
 */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError';
  constructor(
    readonly status: number,
    readonly code: ClientErrorCode,
    message: string,
    readonly extra: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
  }
}

const GENERIC_MESSAGE = 'Что-то пошло не так, попробуй ещё раз';
const NETWORK_MESSAGE = 'Нет связи, проверь интернет';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Разбирает тело ответа с ошибкой. Не в формате `{error}` → `bad_response` с общим текстом. */
export function parseApiError(status: number, body: unknown): ApiRequestError {
  if (isRecord(body) && isRecord(body.error)) {
    const { code, message } = body.error;
    if (typeof code === 'string' && typeof message === 'string') {
      const extra = { ...body };
      delete extra.error;
      return new ApiRequestError(status, code as ErrorCode, message, extra);
    }
  }
  return new ApiRequestError(status, 'bad_response', GENERIC_MESSAGE);
}

export function networkError(cause?: unknown): ApiRequestError {
  const err = new ApiRequestError(0, 'network', NETWORK_MESSAGE);
  if (cause !== undefined) Object.defineProperty(err, 'cause', { value: cause });
  return err;
}

export interface ApiClientOptions {
  /** Префикс API. В dev Vite проксирует `/api` на сервер. */
  baseUrl?: string;
  /** initData из Telegram. Вне Telegram undefined: сервер в dev берёт DEV_AUTH_USER_ID. */
  getInitData?: () => string | undefined;
  fetch?: typeof fetch;
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export function createApiClient(opts: ApiClientOptions = {}) {
  const baseUrl = opts.baseUrl ?? '/api';
  const getInitData = opts.getInitData ?? (() => undefined);
  const doFetch = opts.fetch ?? ((input, init) => fetch(input, init));

  function headers(extra?: HeadersInit): Headers {
    const h = new Headers(extra);
    const initData = getInitData();
    if (initData) h.set('Authorization', `tma ${initData}`);
    return h;
  }

  /** Сырой запрос с авторизацией (нужен SSE). Ошибки HTTP не разбирает. */
  async function raw(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await doFetch(`${baseUrl}${path}`, { ...init, headers: headers(init.headers) });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw networkError(err);
    }
  }

  async function request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const init: RequestInit = { method, signal, headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { ...init.headers, 'Content-Type': 'application/json' };
    }
    const res = await raw(path, init);
    const text = await res.text();
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        throw new ApiRequestError(res.status, 'bad_response', GENERIC_MESSAGE);
      }
    }
    if (!res.ok) throw parseApiError(res.status, json);
    return json as T;
  }

  return {
    raw,
    request,
    get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
    post: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
      request<T>('POST', path, body ?? {}, signal),
    patch: <T>(path: string, body: unknown, signal?: AbortSignal) =>
      request<T>('PATCH', path, body, signal),

    /** Первый запрос приложения: проверка initData и upsert пользователя. */
    auth: () => request<AuthResponse>('POST', '/auth', {}),
    me: (signal?: AbortSignal) => request<Me>('GET', '/me', undefined, signal),
    onboarding: (body: OnboardingRequest) =>
      request<OnboardingResponse>('POST', '/me/onboarding', body),
    createReading: (body: CreateReadingRequest) =>
      request<ReadingResponse>('POST', '/readings', body),
    listReadings: (
      q: {
        kind?: ReadingKind;
        exclude_kind?: ReadingKind;
        parent_id?: string;
        limit?: number;
        cursor?: string;
      },
      signal?: AbortSignal,
    ) => {
      const qs = new URLSearchParams();
      if (q.kind) qs.set('kind', q.kind);
      if (q.exclude_kind) qs.set('exclude_kind', q.exclude_kind);
      if (q.parent_id) qs.set('parent_id', q.parent_id);
      if (q.limit) qs.set('limit', String(q.limit));
      if (q.cursor) qs.set('cursor', q.cursor);
      // qs.size нет в старых WebView iOS: проверяем строку.
      const tail = qs.toString();
      return request<ReadingsPage>('GET', `/readings${tail ? `?${tail}` : ''}`, undefined, signal);
    },
    getReading: (id: string, signal?: AbortSignal) =>
      request<ReadingResponse>('GET', `/readings/${encodeURIComponent(id)}`, undefined, signal),
    /** Карта дня: первый запрос за сутки тянет карту (то же, что оторвать листок). */
    daily: (signal?: AbortSignal) => request<DailyResponse>('GET', '/daily', undefined, signal),
    /** Листок дня: сегодня и вчера, серия оторванных. Работает и до онбординга. */
    leaf: (signal?: AbortSignal) => request<LeafResponse>('GET', '/leaf', undefined, signal),
    /** Оторвать листок: сервер тянет карту дня. Повторный вызов возвращает ту же карту. */
    tearLeaf: () => request<LeafResponse>('POST', '/leaf/tear', {}),
    /** Прошлые листки (история), новые сверху. */
    leaves: (q: { before?: string; limit?: number }, signal?: AbortSignal) => {
      const qs = new URLSearchParams();
      if (q.before) qs.set('before', q.before);
      if (q.limit) qs.set('limit', String(q.limit));
      const tail = qs.toString();
      return request<LeavesResponse>('GET', `/leaves${tail ? `?${tail}` : ''}`, undefined, signal);
    },
    /** Заказ на SKU: сервер считает цену по каталогу и отдаёт ссылку на инвойс. */
    createOrder: (sku: SkuId) => request<CreateOrderResponse>('POST', '/orders', { sku }),
    createInvite: () => request<CompatInviteResponse>('POST', '/compat/invites', {}),
    createManualPair: (body: CompatManualRequest) =>
      request<CompatManualResponse>('POST', '/compat/manual', body),
    compatPair: (pairId: string, signal?: AbortSignal) =>
      request<CompatPair>('GET', `/compat/${encodeURIComponent(pairId)}`, undefined, signal),
    compatPairs: (signal?: AbortSignal) =>
      request<CompatPairsResponse>('GET', '/compat', undefined, signal),
    referrals: (signal?: AbortSignal) =>
      request<ReferralsResponse>('GET', '/referrals', undefined, signal),
    prepareReferralShare: () => request<ReferralShareResponse>('POST', '/referrals/share', {}),
    /** Картинка для сторис по готовому reading (первый вызов рисует, дальше кэш). */
    share: (readingId: string) =>
      request<ShareResponse>('POST', `/share/${encodeURIComponent(readingId)}`, {}),
    /** Вопрос: классификация и safety. Кредит не тратится. */
    ask: (text: string) => request<QuestionResponse>('POST', '/questions', { text }),
    /** Профиль: город (таймзона ставится по городу), пуши. */
    patchMe: (body: PatchMeRequest) => request<Me>('PATCH', '/me', body),
    /** Поиск города по названию и алиасам, топ-10. */
    cities: (q: string, signal?: AbortSignal) =>
      request<CitiesResponse>('GET', `/cities?q=${encodeURIComponent(q)}`, undefined, signal),
    /**
     * Ближайший город к точке. Координаты округляем до двух знаков (около километра): для поиска
     * города этого хватает, точнее серверу знать не нужно.
     */
    nearestCity: (lat: number, lon: number) =>
      request<NearestCityResponse>('POST', '/cities/nearest', {
        lat: Math.round(lat * 100) / 100,
        lon: Math.round(lon * 100) / 100,
      } satisfies NearestCityRequest),
    /** Бесплатный калькулятор натала: только расчёт, сервер ничего не сохраняет. */
    natal: (body: NatalRequest) => request<NatalChartResponse>('POST', '/natal', body),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Клиент приложения: initData берётся из Telegram SDK. */
export const api = createApiClient({ getInitData: initDataRaw });
