import type { Api } from 'grammy';

/**
 * Платёжная часть Bot API за интерфейсом: в проде это `bot.api`, в тестах фейк.
 * Stars: валюта `XTR`, `provider_token` пустой, одна позиция в `prices`.
 */
export interface PaymentsApi {
  createInvoiceLink(args: {
    title: string;
    description: string;
    payload: string;
    stars: number;
  }): Promise<string>;
  refundStarPayment(userId: number, chargeId: string): Promise<unknown>;
}

export const STARS_CURRENCY = 'XTR';

export function telegramPaymentsApi(
  api: Pick<Api, 'createInvoiceLink' | 'refundStarPayment'>,
): PaymentsApi {
  return {
    createInvoiceLink: ({ title, description, payload, stars }) =>
      api.createInvoiceLink(title, description, payload, '', STARS_CURRENCY, [
        { label: title, amount: stars },
      ]),
    refundStarPayment: (userId, chargeId) => api.refundStarPayment(userId, chargeId),
  };
}
