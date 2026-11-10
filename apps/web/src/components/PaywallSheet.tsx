import { getSku, isSkuId } from '@ezokot/core/browser';
import type { ReactNode } from 'react';
import type { PaidOffer } from '../lib/paidReading';
import { Button } from './Button';
import { Sheet } from './Sheet';

export interface PaywallSheetProps {
  /** null: шторка закрыта. */
  offer: PaidOffer | null;
  onPay: () => void;
  onClose: () => void;
  /** Заголовок; по умолчанию название SKU из каталога. */
  title?: ReactNode;
  /** Пояснение под ценой. */
  note?: ReactNode;
}

/**
 * Шторка покупки (концепт v6, `#pay`): что покупаем, цена крупно, «Оплатить» и «Не сейчас».
 * «Оплатить» открывает нативное окно оплаты Telegram, сумму там считает сервер.
 */
export function PaywallSheet({ offer, onPay, onClose, title, note }: PaywallSheetProps) {
  const what = offer && isSkuId(offer.sku) ? getSku(offer.sku).title_ru : 'Покупка';
  return (
    <Sheet
      open={offer !== null}
      onClose={onClose}
      caption="покупка в telegram stars"
      title={offer ? (title ?? what) : undefined}
    >
      {offer && (
        <>
          <div className="text-center font-display text-[52px] leading-none font-bold text-gold italic">
            {offer.stars} ★
          </div>
          {note && <p className="m-0 text-center text-[13px] text-ink-soft">{note}</p>}
          <Button onClick={onPay}>Оплатить {offer.stars} ★</Button>
          <Button variant="secondary" onClick={onClose}>
            Не сейчас
          </Button>
        </>
      )}
    </Sheet>
  );
}
