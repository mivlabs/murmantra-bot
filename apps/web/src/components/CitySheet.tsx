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
  onSaved?: (me: Me) => void;
  /**
   * Режим выбора без сохранения в профиль (город рождения для натала): город просто
   * возвращается, `PATCH /me` не вызывается.
   */
  onPick?: (city: City) => void;
  /** Пояснение под заголовком. */
  note?: string;
  /** Заголовок и подпись над ним, если город не «где ты сейчас». */
  title?: string;
  label?: string;
}

const DEBOUNCE_MS = 250;

/**
 * Выбор города для хорара (business-processes 2.8 п. 1): поиск по справочнику `GET /cities`
 * или «Определить» через Telegram LocationManager → `POST /cities/nearest`. Координаты уходят
 * только в этот запрос, в профиль пишется город (`PATCH /me {city_id}`, таймзона по городу).
 */
export function CitySheet({ open, onClose, onSaved, onPick, note, title, label }: CitySheetProps) {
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
        } else toast.show('Рядом не нашлось города из справочника. Найди свой поиском.');
      } else if (loc.status === 'denied') {
        if (!openLocationSettings()) toast.show('Без доступа к геопозиции найди город поиском.');
      } else if (loc.status === 'unsupported') {
        toast.show('Здесь геопозиция недоступна. Найди город поиском.');
      } else {
        toast.show('Не получилось определить. Найди город поиском.', 'error');
      }
    } catch (err) {
      toast.show(toPortraitError(err).message, 'error');
    } finally {
      setLocating(false);
    }
  };

  const pick = async (c: City) => {
    if (saving !== null) return;
    if (onPick) {
      haptic.select();
      onPick(c);
      return;
    }
    setSaving(c.id);
    try {
      const me = await api.patchMe({ city_id: c.id });
      haptic.success();
      await qc.invalidateQueries({ queryKey: ME_KEY });
      onSaved?.(me);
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
      label={label ?? 'Карта неба строится на твой город'}
      title={title ?? 'Где ты сейчас?'}
      sub={note ?? 'Запомним город, чтобы не спрашивать каждый раз. Сменить можно в настройках.'}
    >
      <div className="mt-4 flex h-14 shrink-0 items-center gap-2 rounded-[28px] border-[1.5px] border-ink bg-field py-[5px] pr-[5px] pl-5">
        <label htmlFor={inputId} className="sr-only">
          Город
        </label>
        <input
          id={inputId}
          className="min-w-0 flex-1 border-0 bg-transparent font-serif text-[18px] text-ink outline-none"
          type="text"
          inputMode="search"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Начни писать: Москва, Питер…"
          maxLength={64}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {text && (
          <button
            type="button"
            aria-label="Очистить"
            onClick={() => setText('')}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent"
          >
            <svg
              aria-hidden
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>
      <ul
        aria-label="Найденные города"
        aria-busy={search.isFetching || undefined}
        className="no-scrollbar m-0 mt-1 flex max-h-[34vh] list-none flex-col overflow-y-auto p-0"
      >
        {list.map((c) => {
          const right =
            saving === c.id ? '···' : c.id === near?.id ? 'рядом с тобой' : citySubtitle(c);
          return (
            <li key={c.id}>
              <button
                type="button"
                disabled={saving !== null}
                onClick={() => void pick(c)}
                className="flex h-[46px] w-full cursor-pointer items-baseline gap-2 border-0 border-b border-hair bg-transparent px-0 pt-3 pb-0 text-left text-ink"
              >
                <span className="font-serif text-[19px] leading-6 whitespace-nowrap">
                  {c.name_ru}
                </span>
                <span aria-hidden className="leader" />
                {right && (
                  <span
                    className={cx(
                      'max-w-[55%] truncate font-serif text-[15px] leading-5 italic',
                      c.id === near?.id ? 'text-blue' : 'text-grey',
                    )}
                  >
                    {right}
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {q.length > 0 && search.isSuccess && list.length === 0 && (
          <li className="small py-3">Такого не нашли. Попробуй ближайший крупный город.</li>
        )}
      </ul>
      {/* Город рождения по геопозиции не определить: там только поиск. */}
      {!onPick && (
        <Button
          variant="secondary"
          className="mt-[18px]"
          loading={locating}
          onClick={() => void locate()}
        >
          Определить по геопозиции
        </Button>
      )}
      <Button variant="text" onClick={onClose}>
        Не сейчас
      </Button>
    </Sheet>
  );
}
