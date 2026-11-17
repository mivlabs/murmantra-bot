import { QUESTION_MAX, QUESTION_MIN, type Reading } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { AskField } from '../../components/AskField';
import { PaywallSheet } from '../../components/PaywallSheet';
import { StreamText } from '../../components/StreamText';
import { useToast } from '../../components/Toast';
import { sectionsFromOutput, splitStream } from '../../lib/portrait';
import { fill, plural, S } from '../../lib/text';
import { askStepFromError, type AskStep } from '../ask/flow';
import { SafetyRefusal } from '../ask/SafetyRefusal';
import { toPortraitError } from '../portrait/flow';
import { FOLLOWUPS_PER_PARENT, followupsLeft, followupsOf } from './thread';

/** Пакет уточнений для показа цены. Сумму инвойса считает сервер. */
const PACK = getSku('followup5');

/** Уточнений к одному раскладу не больше 5 (упавшие не в счёт): берём с запасом. */
const FOLLOWUPS_LIST_LIMIT = 20;

const STARS_WORD = ['звезду', 'звезды', 'звёзд'] as const;

type Refused = Extract<AskStep, { step: 'refused' }>;

/**
 * Уточнения к раскладу на 3 и 5 карт: до 5 вопросов под раскладом. Каждое уточнение проходит
 * `POST /questions` (safety), потом `POST /readings {kind: followup}` через `usePaidReading`:
 * есть уточнение в запасе, оно списывается; нет, открывается талон пакета и оплата.
 */
export function Followups({
  parent,
  onCrisis,
}: {
  parent: Reading;
  /** Уточнение оказалось кризисным: экран расклада убирает всё платное. */
  onCrisis?: () => void;
}) {
  const me = useMe();
  const toast = useToast();
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);
  /** Созданные в этом заходе: их ещё нет в кэше списка. */
  const [added, setAdded] = useState<Reading[]>([]);
  /** Тексты уточнений этого захода: у созданных (ответ POST) поля `question` нет. */
  const [texts, setTexts] = useState<Record<string, string>>({});
  /** Вопрос последней неуспешной попытки: тот же текст не создаёт новый question_id. */
  const lastAsk = useRef<{ text: string; questionId: string } | null>(null);

  const q = useQuery({
    queryKey: ['followups', parent.id],
    queryFn: ({ signal }) =>
      api.listReadings({ parent_id: parent.id, limit: FOLLOWUPS_LIST_LIMIT }, signal),
  });
  const list = followupsOf([...(q.data?.items ?? []), ...added], parent.id);
  const left = followupsLeft(list);
  const credits = me.data?.balances?.followup ?? 0;
  const busy = asking || paid.busy;
  const crisis = refused?.crisis === true;

  const send = async () => {
    if (busy) return;
    const t = draft.trim();
    if (t.length < QUESTION_MIN) {
      toast.show('Напиши уточнение чуть подробнее.', 'error');
      return;
    }
    setRefused(null);
    let questionId: string;
    if (lastAsk.current?.text === t) {
      questionId = lastAsk.current.questionId;
    } else {
      setAsking(true);
      try {
        questionId = (await api.ask(t)).question_id;
        lastAsk.current = { text: t, questionId };
      } catch (err) {
        const step = askStepFromError(err);
        if (step.step === 'refused') {
          setRefused(step);
          if (step.crisis) onCrisis?.();
        } else if (step.step === 'error') toast.show(step.error.message, 'error');
        return;
      } finally {
        setAsking(false);
      }
    }
    const out = await paid.run(
      { kind: 'followup', question_id: questionId, parent_id: parent.id },
      { confirm: paywall.confirm },
    );
    if (!out) return;
    if (out.status === 'created') {
      lastAsk.current = null;
      setAdded((a) => [...a, out.reading]);
      setTexts((x) => ({ ...x, [out.reading.id]: t }));
      setDraft('');
    } else if (out.status === 'error') {
      toast.show(toPortraitError(out.error).message, 'error');
    }
  };

  return (
    <section aria-label="Уточнения к раскладу" className="mt-6 shrink-0">
      <div className="label flex items-baseline justify-between border-b border-ink pb-1.5">
        <h2 className="label">Уточнения</h2>
        <span aria-live="polite" className="tracking-[0.08em]">
          осталось {left} из {FOLLOWUPS_PER_PARENT}
        </span>
      </div>
      {list.length > 0 && (
        <ol className="m-0 list-none p-0">
          {list.map((r) => (
            <li key={r.id} className="border-b border-hair py-3.5">
              {(texts[r.id] ?? r.question) && (
                <p className="font-serif text-[19px] leading-[25px] italic">
                  {texts[r.id] ?? r.question}
                </p>
              )}
              <FollowupAnswer reading={r} />
            </li>
          ))}
        </ol>
      )}
      {refused && (
        <div className="mt-3.5">
          <SafetyRefusal
            message={refused.message}
            refusal={refused.refusal}
            crisis={refused.crisis}
          />
        </div>
      )}
      {!crisis && left > 0 && (
        <>
          <AskField
            className="mt-3.5"
            label="Уточнение к раскладу"
            placeholder="А что будет, если…"
            maxLength={QUESTION_MAX}
            value={draft}
            onChange={setDraft}
            onSubmit={() => void send()}
            busy={busy}
          />
          <p className="note mt-2">
            {credits > 0
              ? fill(S.stock.followup, { n: credits })
              : `${PACK.credits} уточнений за ${PACK.stars} ${plural(PACK.stars, STARS_WORD)}. Хватит на этот расклад или на следующие.`}
          </p>
        </>
      )}
      {left === 0 && <p className="note mt-3">К этому раскладу уточнения закончились.</p>}
      <PaywallSheet
        {...paywall.sheet}
        title="Уточнения"
        note="Пять уточнений: к этому раскладу или к следующим."
      />
    </section>
  );
}

function FollowupAnswer({ reading }: { reading: Reading }) {
  const live = useLiveReading(reading);
  const out = live.reading?.output;
  const s = out ? sectionsFromOutput(out) : live.text ? splitStream(live.text) : null;
  const streaming = live.streaming && !out;
  if (live.failed) {
    return (
      <p className="small mt-2 text-grey">
        {live.error?.message ?? 'Ответ не дописался. Уточнение вернулось в запас.'}
      </p>
    );
  }
  return (
    <div className="mt-2" aria-busy={streaming}>
      {s?.body ? (
        <StreamText text={s.body} streaming={streaming && s.section === 'body'} />
      ) : (
        <p className="voice typing-caret text-grey">{streaming ? 'Смотрим в карты' : ''}</p>
      )}
      {s?.advice && <p className="reading mt-2 font-semibold">{s.advice}</p>}
    </div>
  );
}
