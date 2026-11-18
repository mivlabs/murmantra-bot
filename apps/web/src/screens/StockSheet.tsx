import { packsFor } from '@ezokot/core/browser';
import { useMe } from '../app/me';
import { useBuyPack } from '../app/paid';
import { Button } from '../components/Button';
import { PaywallSheet } from '../components/PaywallSheet';
import { Sheet } from '../components/Sheet';
import { fill, S } from '../lib/text';

const ROWS = [
  ['tarot3', S.stock.tarot3],
  ['tarot5', S.stock.tarot5],
  ['horary', S.stock.horary],
  ['followup', S.stock.followup],
  ['matrix_full', 'Полная матрица: {n}'],
  ['compat', 'Разборы пары: {n}'],
  ['natal', 'Толкования натальной карты: {n}'],
] as const;

/** Строки запаса по балансам из `GET /me`: только то, что есть. */
export function stockRows(balances: Readonly<Record<string, number>> | undefined): string[] {
  if (!balances) return [];
  return ROWS.flatMap(([kind, tpl]) => {
    const n = balances[kind] ?? 0;
    return n > 0 ? [fill(tpl, { n })] : [];
  });
}

/**
 * «Запас»: что куплено и подарено и ещё не потрачено. Пополняется покупкой расклада в запас
 * (талон покупки) или подарком. Балансы считает сервер.
 */
export function StockSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const pack = useBuyPack();
  const rows = stockRows(me.data?.balances);
  const refill = () => {
    const { preferred } = packsFor('tarot3', { firstPurchase: me.data?.first_purchase === true });
    onClose();
    void pack.buy(preferred);
  };
  return (
    <>
      <Sheet open={open} onClose={onClose} label="Куплено и подарено" title={S.stock.title}>
        {rows.length > 0 ? (
          <ul className="m-0 mt-3 list-none border-t border-ink p-0">
            {rows.map((r) => (
              <li key={r} className="border-b border-hair py-3 font-serif text-[19px] leading-6">
                {r}
              </li>
            ))}
          </ul>
        ) : (
          <p className="voice mt-3">{S.stock.empty}</p>
        )}
        <Button className="mt-4" loading={pack.busy} onClick={refill}>
          {S.stock.refill}
        </Button>
        <Button variant="text" onClick={onClose}>
          Закрыть
        </Button>
      </Sheet>
      <PaywallSheet {...pack.sheet} note="Было, сейчас, будет: расклад на твой вопрос." />
    </>
  );
}
