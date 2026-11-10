import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiRequestError } from '../../api/client';
import { useMe } from '../../app/me';
import { usePaidReading } from '../../app/paid';
import { CitySheet } from '../../components/CitySheet';
import { useToast } from '../../components/Toast';
import { toPortraitError } from '../portrait/flow';
import { readingNavState } from '../paths';
import { HoraryPaywallSheet, useHoraryPaywall } from './HoraryPaywallSheet';

const isCityRequired = (e: unknown) => e instanceof ApiRequestError && e.code === 'city_required';

/**
 * Хорар на вопрос (business-processes 2.8): без города сначала шторка выбора города, затем
 * `POST /readings {kind: horary}` через общий платный флоу с шторкой «1 или 3 вопроса».
 * 409 `city_required` (город потерялся между запросами) тоже открывает выбор города.
 * Повторный вопрос за сутки сервер отдаёт прошлым ответом (`duplicate`), экран это поясняет.
 * `elements` надо отрендерить на экране: это шторки.
 */
export function useHoraryAsk() {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const paid = usePaidReading();
  const paywall = useHoraryPaywall();
  /** Вопрос, который ждёт выбора города. */
  const [cityFor, setCityFor] = useState<string | null>(null);

  const run = useCallback(
    async (questionId: string, cityKnown = false) => {
      if (!cityKnown && me.data && me.data.city_id === null) {
        setCityFor(questionId);
        return;
      }
      const out = await paid.run(
        { kind: 'horary', question_id: questionId },
        { confirm: paywall.confirm },
      );
      if (!out) return;
      if (out.status === 'created') {
        void navigate(`/readings/${out.reading.id}`, {
          replace: true,
          state: readingNavState(out.duplicate ? { repeat: true } : { fresh: true }),
        });
      } else if (out.status === 'error') {
        if (isCityRequired(out.error)) setCityFor(questionId);
        else toast.show(toPortraitError(out.error).message, 'error');
      }
    },
    [me.data, paid, paywall.confirm, navigate, toast],
  );

  const elements = (
    <>
      <CitySheet
        open={cityFor !== null}
        onClose={() => setCityFor(null)}
        onSaved={() => {
          const q = cityFor;
          setCityFor(null);
          if (q) void run(q, true);
        }}
      />
      <HoraryPaywallSheet {...paywall.sheet} />
    </>
  );

  return { ask: run, busy: paid.busy, elements };
}
