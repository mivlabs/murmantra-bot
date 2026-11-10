import type { SkuId } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/Sheet';
import { Pill } from '../../components/Tile';
import { cx } from '../../lib/cx';
import type { PaidChoice, PaidOffer } from '../../lib/paidReading';
import { questionsWord } from '../ask/flow';

/** Варианты на шторке хорара: одиночный вопрос и пакет. Цены для показа, списывает сервер. */
export const HORARY_PACKS: readonly SkuId[] = ['horary1', 'horary3'];

export interface HoraryPack {
  sku: SkuId;
  stars: number;
  questions: number;
  /** Сколько звёзд экономит пакет против одиночных вопросов. */
  saving: number;
}

export function horaryPacks(): HoraryPack[] {
  const single = getSku('horary1');
  return HORARY_PACKS.map((sku) => {
    const s = getSku(sku);
    return {
      sku,
      stars: s.stars,
      questions: s.credits,
      saving: Math.max(0, single.stars * s.credits - s.stars),
    };
  });
}

/** Шторка перед инвойсом хорара как `confirm` для `usePaidReading().run`. */
export function useHoraryPaywall() {
  const [offer, setOffer] = useState<PaidOffer | null>(null);
  const resolver = useRef<((v: false | PaidChoice) => void) | null>(null);

  const settle = useCallback((v: false | PaidChoice) => {
    resolver.current?.(v);
    resolver.current = null;
    setOffer(null);
  }, []);

  const confirm = useCallback((o: PaidOffer) => {
    resolver.current?.(false);
    haptic.warning();
    setOffer(o);
    return new Promise<false | PaidChoice>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  return {
    confirm,
    sheet: {
      offer,
      onPay: (sku: SkuId) => settle({ sku }),
      onClose: () => settle(false),
    },
  };
}

export interface HoraryPaywallSheetProps {
  offer: PaidOffer | null;
  onPay: (sku: SkuId) => void;
  onClose: () => void;
}

/**
 * Покупка хорара (концепт v6, `#pay`): рядом одиночный вопрос и пакет из трёх, экономия пакета
 * видна. «Оплатить» открывает окно Telegram на выбранный SKU.
 */
export function HoraryPaywallSheet({ offer, onPay, onClose }: HoraryPaywallSheetProps) {
  const packs = horaryPacks();
  const [picked, setPicked] = useState<SkuId>('horary1');
  useEffect(() => {
    // Открылась шторка: по умолчанию тот SKU, что предложил сервер.
    if (offer) setPicked(offer.sku === 'horary3' ? 'horary3' : 'horary1');
  }, [offer]);
  const chosen = packs.find((p) => p.sku === picked) ?? packs[0];

  return (
    <Sheet
      open={offer !== null}
      onClose={onClose}
      caption="покупка в telegram stars"
      title="Спросить звёзды"
    >
      <p className="m-0 text-center text-[13px] text-ink-soft">
        Карта неба на минуту вопроса: да или нет и когда.
      </p>
      <div role="radiogroup" aria-label="Сколько вопросов" className="flex flex-col gap-2">
        {packs.map((p) => {
          const on = p.sku === picked;
          return (
            <button
              key={p.sku}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                haptic.select();
                setPicked(p.sku);
              }}
              className={cx(
                'grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 rounded-[18px] border bg-[#FFFDF8] px-4 py-3 text-left text-ink transition-[box-shadow,border-color] duration-200',
                on ? 'border-gold shadow-[0_0_0_3px_#9C7A3C33]' : 'border-line',
              )}
            >
              <span className="font-display text-[24px] leading-none font-bold italic">
                {questionsWord(p.questions)}
              </span>
              <span className="row-span-2 self-center font-display text-[30px] leading-none font-bold text-gold italic">
                {p.stars} ★
              </span>
              <span className="mt-1 text-[12.5px] text-ink-soft">
                {p.saving > 0 ? (
                  <>
                    <Pill>выгоднее на {p.saving} ★</Pill>{' '}
                    <span className="align-middle">
                      {Math.round(p.stars / p.questions)} ★ за вопрос
                    </span>
                  </>
                ) : (
                  'один вопрос сейчас'
                )}
              </span>
            </button>
          );
        })}
      </div>
      {chosen && <Button onClick={() => onPay(chosen.sku)}>Оплатить {chosen.stars} ★</Button>}
      <Button variant="secondary" onClick={onClose}>
        Не сейчас
      </Button>
    </Sheet>
  );
}
