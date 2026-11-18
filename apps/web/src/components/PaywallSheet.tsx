import type { SkuId } from '@ezokot/contracts';
import { getSku, isSkuId, packsFor } from '@ezokot/core/browser';
import { useEffect, useState, type ReactNode } from 'react';
import { useMe } from '../app/me';
import { track } from '../lib/analytics';
import type { PaidOffer } from '../lib/paidReading';
import { plural, S } from '../lib/text';
import { Button } from './Button';
import { Option } from './Option';
import { Star, Tag } from './marks';
import { Sheet } from './Sheet';

export interface PaywallSheetProps {
  /** null: талон закрыт. */
  offer: PaidOffer | null;
  /** «Оплатить»: выбранный SKU (тот, что предложил сервер, или другой пакет того же вида). */
  onPay: (sku: SkuId) => void;
  onClose: () => void;
  /** Заголовок; по умолчанию по виду покупки. */
  title?: ReactNode;
  /** Пояснение под заголовком. */
  note?: ReactNode;
}

export interface PackView {
  sku: SkuId;
  stars: number;
  title: string;
  text: string;
  /** Кобальтовый ярлык: «цена первой покупки», «выгоднее на 26 звёзд». */
  tag: string | null;
}

const STARS = ['звезда', 'звезды', 'звёзд'] as const;
const STARS_ACC = ['звезду', 'звезды', 'звёзд'] as const;

/**
 * Варианты на талоне покупки по SKU из 402. Состав и вариант по умолчанию из каталога
 * (`packsFor`), экономия пакета считается от цены одиночной покупки. Цены только для показа:
 * сумму инвойса считает сервер.
 */
export function packViews(offerSku: string, firstPurchase: boolean): PackView[] {
  if (!isSkuId(offerSku)) return [];
  const kind = getSku(offerSku).creditKind;
  const { skus } = packsFor(kind, { firstPurchase });
  // Сервер предложил SKU, которого нет в наборе (например, стартовый уже недоступен): только его.
  const list = skus.includes(offerSku) ? skus : [offerSku];
  const single = list.map(getSku).find((s) => s.credits === 1);
  const unit = kind === 'horary' ? 'вопрос' : 'расклад';
  return list.map((id) => {
    const s = getSku(id);
    const copy = PACK_COPY[id];
    const per = Math.round(s.stars / s.credits);
    const saving = single ? single.stars * s.credits - s.stars : 0;
    return {
      sku: id,
      stars: s.stars,
      title: copy?.title ?? s.title_ru,
      text:
        s.credits === 1
          ? (copy?.text ?? s.description_ru)
          : `${per} ${plural(per, STARS)} за ${unit}`,
      tag: s.firstPurchaseOnly
        ? S.purchase.starter_tag
        : saving > 0
          ? `выгоднее на ${saving} ${plural(saving, STARS_ACC)}`
          : null,
    };
  });
}

const PACK_COPY: Partial<Record<SkuId, { title: string; text?: string }>> = {
  tarot3: { title: S.purchase.single_title, text: S.purchase.single_text },
  tarot3_start: { title: S.purchase.starter_title },
  tarot3_x5: { title: S.purchase.pack5_title },
  horary1: { title: S.purchase.horary1_title, text: S.purchase.horary1_text },
  horary3: { title: S.purchase.horary3_title },
};

const KIND_TITLE: Record<string, string> = {
  tarot3: 'Три карты',
  tarot5: 'Что он думает',
  horary: 'Спросить звёзды',
  followup: 'Пять уточнений',
  matrix_full: S.matrix.full_title,
  compat: 'Полный разбор пары',
  natal: S.natal.full_title,
};

/**
 * Талон покупки: что покупаем, варианты (один расклад, стартовый набор, пакет), «Оплатить» и
 * «Не сейчас». «Оплатить» открывает нативное окно оплаты Telegram, сумму там считает сервер.
 */
export function PaywallSheet({ offer, onPay, onClose, title, note }: PaywallSheetProps) {
  const me = useMe();
  // Пока `/me` не пришёл, стартовый набор не предлагаем: сервер всё равно решает сам.
  const firstPurchase = me.data?.first_purchase === true;
  const packs = offer ? packViews(offer.sku, firstPurchase) : [];
  const [picked, setPicked] = useState<SkuId | null>(null);
  const offerSku = offer?.sku ?? null;
  const hasStarter = packs.some((p) => p.sku === 'tarot3_start');

  useEffect(() => {
    // Открылся талон: выбран тот SKU, что предложил сервер.
    setPicked(offerSku && isSkuId(offerSku) ? offerSku : null);
  }, [offerSku]);
  useEffect(() => {
    if (offerSku && hasStarter) track('starter_shown', {});
  }, [offerSku, hasStarter]);

  const chosen = packs.find((p) => p.sku === picked) ?? packs[0] ?? null;
  const kind = offer && isSkuId(offer.sku) ? getSku(offer.sku).creditKind : '';

  return (
    <Sheet
      open={offer !== null}
      onClose={onClose}
      label={S.purchase.label}
      title={offer ? (title ?? KIND_TITLE[kind] ?? 'Покупка') : undefined}
      sub={note}
    >
      {offer && chosen && (
        <>
          {packs.length > 1 ? (
            <div role="radiogroup" aria-label="Сколько купить" className="mt-4 flex flex-col gap-2">
              {packs.map((p) => (
                <Option
                  key={p.sku}
                  title={p.title}
                  sub={
                    <>
                      {p.tag && (
                        <Tag tone="blue" className="block text-[10.5px]! whitespace-normal!">
                          {p.tag}
                        </Tag>
                      )}
                      {p.text}
                    </>
                  }
                  right={<BigPrice stars={p.stars} />}
                  selected={p.sku === chosen.sku}
                  onSelect={() => setPicked(p.sku)}
                />
              ))}
            </div>
          ) : (
            <div className="mt-4 flex items-baseline justify-between gap-3 border-y border-ink py-3">
              <span className="min-w-0 font-serif text-[19px] leading-6">{chosen.title}</span>
              <BigPrice stars={chosen.stars} />
            </div>
          )}
          <Button className="mt-4" price={chosen.stars} onClick={() => onPay(chosen.sku)}>
            {S.purchase.pay}
          </Button>
          <Button variant="text" onClick={onClose}>
            {S.purchase.later}
          </Button>
          <p className="note text-center">{S.purchase.note_once}</p>
        </>
      )}
    </Sheet>
  );
}

function BigPrice({ stars }: { stars: number }) {
  return (
    <span
      aria-label={`${stars} звёзд Telegram`}
      className="inline-flex items-baseline gap-1 font-serif text-[26px] leading-[30px] font-bold whitespace-nowrap tabular-nums"
    >
      {stars}
      <Star size={14} />
    </span>
  );
}
