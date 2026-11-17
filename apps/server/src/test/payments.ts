import type { PaymentsApi } from '../modules/payments/api';

/** Фейковый Bot API для оплаты: записывает вызовы, ничего не шлёт в Telegram. */
export class FakePaymentsApi implements PaymentsApi {
  invoices: { title: string; description: string; payload: string; stars: number }[] = [];
  refunds: { userId: number; chargeId: string }[] = [];
  /** Если задано, следующий вызов бросит эту ошибку. */
  failNext: Error | null = null;

  async createInvoiceLink(args: {
    title: string;
    description: string;
    payload: string;
    stars: number;
  }): Promise<string> {
    this.throwIfFailing();
    this.invoices.push(args);
    return `https://t.me/$fake_invoice_${args.payload}`;
  }

  async refundStarPayment(userId: number, chargeId: string): Promise<true> {
    this.throwIfFailing();
    this.refunds.push({ userId, chargeId });
    return true;
  }

  private throwIfFailing() {
    const err = this.failNext;
    if (err) {
      this.failNext = null;
      throw err;
    }
  }
}
