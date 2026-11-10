import type { Reading } from '@ezokot/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { useInvalidateMe, useMe } from '../../app/me';
import { toPortraitError, type PortraitError } from '../portrait/flow';

export type DailyPhase =
  /** Ждём `/me`: ещё не знаем, открыта ли карта сегодня. */
  | 'checking'
  /** Рубашка, ждём тапа «Вытянуть». */
  | 'ready'
  /** Запрос `GET /daily`. */
  | 'drawing'
  /** Карта есть (переворот, стрим или готовый текст). */
  | 'drawn'
  | 'error';

export interface DailyState {
  phase: DailyPhase;
  reading: Reading | null;
  localDate: string | null;
  /** true: карту открыли раньше, показываем лицом вверх без анимации. */
  instant: boolean;
  error: PortraitError | null;
  draw: () => void;
}

/**
 * Карта дня (docs/business-processes.md 2.3). Если сегодня карта ещё не открыта (`me.limits`),
 * показываем рубашку и тянем по тапу: `GET /daily` создаёт запись и запускает генерацию.
 * Если уже открыта, сразу запрашиваем ту же запись и показываем карту открытой.
 */
export function useDaily(): DailyState {
  const me = useMe();
  const invalidateMe = useInvalidateMe();
  const [reading, setReading] = useState<Reading | null>(null);
  const [localDate, setLocalDate] = useState<string | null>(null);
  const [instant, setInstant] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<PortraitError | null>(null);
  const auto = useRef(false);
  const busy = useRef(false);

  const load = useCallback(
    (asOpened: boolean) => {
      if (busy.current) return;
      busy.current = true;
      setLoading(true);
      setError(null);
      // Сброс до ответа: если сервер перезапустил упавшую карту с тем же id, стрим переподключится.
      setReading(null);
      api
        .daily()
        .then((res) => {
          setInstant(asOpened && res.reading.status === 'done');
          setLocalDate(res.local_date);
          setReading(res.reading);
          invalidateMe();
        })
        .catch((err: unknown) => setError(toPortraitError(err)))
        .finally(() => {
          busy.current = false;
          setLoading(false);
        });
    },
    [invalidateMe],
  );

  const opened = me.data?.limits ? !me.data.limits.daily_card : null;
  useEffect(() => {
    if (opened === true && !auto.current && !reading) {
      auto.current = true;
      load(true);
    }
  }, [opened, reading, load]);

  const draw = useCallback(() => load(false), [load]);

  let phase: DailyPhase;
  if (error) phase = 'error';
  else if (reading) phase = 'drawn';
  else if (loading) phase = 'drawing';
  // `/me` упал: не держим экран, тянуть карту можно и без него.
  else if (opened === null && me.isPending) phase = 'checking';
  else if (opened === true) phase = 'drawing';
  else phase = 'ready';

  return { phase, reading, localDate, instant, error, draw };
}
