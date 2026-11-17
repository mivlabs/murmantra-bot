import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiRequestError } from '../../api/client';
import { useMe } from '../../app/me';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { CitySheet } from '../../components/CitySheet';
import { PaywallSheet } from '../../components/PaywallSheet';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { S } from '../../lib/text';
import { toPortraitError } from '../portrait/flow';
import { readingNavState } from '../paths';

const isCityRequired = (e: unknown) => e instanceof ApiRequestError && e.code === 'city_required';

/**
 * Вопрос звёздам (business-processes 2.8): без города сначала шторка выбора города, затем
 * `POST /readings {kind: horary}` через общий платный флоу с талоном «1 или 3 вопроса».
 * 409 `city_required` (город потерялся между запросами) тоже открывает выбор города.
 * Повторный вопрос за сутки сервер отдаёт прошлым ответом (`duplicate`), экран это поясняет.
 * `elements` надо отрендерить на экране: это шторки.
 */
export function useHoraryAsk() {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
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
        if (out.duplicate) track('dup_question_shown', { kind: 'horary' });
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
        note={S.horary.city_ask}
        onSaved={() => {
          const q = cityFor;
          setCityFor(null);
          if (q) void run(q, true);
        }}
      />
      <PaywallSheet
        {...paywall.sheet}
        title={S.ladder.stars_title}
        note="Карта неба на минуту вопроса: да, нет и когда."
      />
    </>
  );

  return { ask: run, busy: paid.busy, elements };
}
