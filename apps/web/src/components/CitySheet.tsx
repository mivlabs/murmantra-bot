import type { City, Me } from '@ezokot/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { api } from '../api/client';
import { ME_KEY } from '../app/me';
import { haptic, openLocationSettings, requestLocation } from '../app/telegram';
import { citySubtitle } from '../lib/cities';
import { cx } from '../lib/cx';
import { toPortraitError } from '../screens/portrait/flow';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

export interface CitySheetProps {
  open: boolean;
  onClose: () => void;
  /** Город сохранён в профиль (`PATCH /me`). */
  onSaved: (me: Me) => void;
  /** Пояснение под заголовком. */
  note?: string;
}

const DEBOUNCE_MS = 250;

/**
 * Выбор города для хорара (business-processes 2.8 п. 1): поиск по справочнику `GET /cities`
 * или «Определить» через Telegram LocationManager → `POST /cities/nearest`. Координаты уходят
 * только в этот запрос, в профиль пишется город (`PATCH /me {city_id}`, таймзона по городу).
 */
export function CitySheet({ open, onClose, onSaved, note }: CitySheetProps) {
  const inputId = useId();
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [near, setNear] = useState<City | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    if (open) return;
    setText('');
    setQ('');
    setNear(null);
  }, [open]);

  const search = useQuery({
    queryKey: ['cities', q],
    queryFn: ({ signal }) => api.cities(q, signal),
    enabled: open && q.length > 0,
    staleTime: 5 * 60_000,
  });

  const locate = async () => {
    setLocating(true);
    try {
      const loc = await requestLocation();
      if (loc.status === 'ok') {
        const res = await api.nearestCity(loc.lat, loc.lon);
        if (res.city) {
          haptic.select();
          setNear(res.city);
        } else toast.show('Рядом не нашли город из справочника, найди свой поиском');
      } else if (loc.status === 'denied') {
        if (!openLocationSettings()) toast.show('Без доступа к геопозиции найди город поиском');
      } else if (loc.status === 'unsupported') {
        toast.show('Здесь геопозиция недоступна, найди город поиском');
      } else {
        toast.show('Не получилось определить, найди город поиском', 'error');
      }
    } catch (err) {
      toast.show(toPortraitError(err).message, 'error');
    } finally {
      setLocating(false);
    }
  };

  const pick = async (c: City) => {
    if (saving !== null) return;
    setSaving(c.id);
    try {
      const me = await api.patchMe({ city_id: c.id });
      haptic.success();
      await qc.invalidateQueries({ queryKey: ME_KEY });
      onSaved(me);
    } catch (err) {
      toast.show(toPortraitError(err).message, 'error');
    } finally {
      setSaving(null);
    }
  };

  const items = search.data?.items ?? [];
  const list = near ? [near, ...items.filter((c) => c.id !== near.id)] : items;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      caption="карта неба строится на твой город"
      title="Где ты сейчас?"
    >
      <p className="m-0 text-center text-[13px] text-ink-soft">
        {note ?? 'Запомним город, чтобы не спрашивать каждый раз. Сменить можно в настройках.'}
      </p>
      <label htmlFor={inputId} className="sr-only">
        Город
      </label>
      <input
        id={inputId}
        className="field-input"
        type="search"
        inputMode="search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Начни писать: Москва, Питер…"
        maxLength={64}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button variant="secondary" loading={locating} onClick={() => void locate()}>
        ⌖ Определить по геопозиции
      </Button>
      <ul
        aria-label="Найденные города"
        aria-busy={search.isFetching || undefined}
        className="m-0 flex max-h-[38vh] list-none flex-col gap-1.5 overflow-y-auto p-0"
      >
        {list.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void pick(c)}
              className={cx(
                'flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-line bg-[#FFFDF8] px-3.5 py-2.5 text-left text-ink',
                c.id === near?.id && 'border-gold',
              )}
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{c.name_ru}</span>
                {citySubtitle(c) && (
                  <span className="block truncate text-[12.5px] text-ink-soft">
                    {citySubtitle(c)}
                  </span>
                )}
              </span>
              <span className="caps shrink-0 text-[10px] text-gold-text">
                {saving === c.id ? '···' : c.id === near?.id ? 'рядом с тобой' : ''}
              </span>
            </button>
          </li>
        ))}
        {q.length > 0 && search.isSuccess && list.length === 0 && (
          <li className="py-2 text-center text-[13px] text-ink-soft">
            Такого не нашли. Попробуй ближайший крупный город
          </li>
        )}
      </ul>
    </Sheet>
  );
}
