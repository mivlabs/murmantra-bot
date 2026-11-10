import { QUESTION_MAX, QUESTION_MIN, type Reading } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { PaywallSheet } from '../../components/PaywallSheet';
import { PriceTag } from '../../components/PriceTag';
import { StreamText } from '../../components/StreamText';
import { Pill } from '../../components/Tile';
import { useToast } from '../../components/Toast';
import { sectionsFromOutput, splitStream } from '../../lib/portrait';
import { askStepFromError, type AskStep } from '../ask/flow';
import { SafetyRefusal } from '../ask/SafetyRefusal';
import { toPortraitError } from '../portrait/flow';
import { FOLLOWUPS_PER_PARENT, followupsLeft, followupsOf } from './thread';

/** Цена пакета для показа (`/catalog` на сервере нет). Сумму инвойса считает сервер. */
const PACK_STARS = getSku('followup5').stars;

/** Уточнений к одному раскладу не больше 5 (упавшие не в счёт): берём с запасом. */
const FOLLOWUPS_LIST_LIMIT = 20;

type Refused = Extract<AskStep, { step: 'refused' }>;

/**
 * Уточнения к раскладу на 3 и 5 карт: чат до 5 сообщений. Каждое уточнение проходит
 * `POST /questions` (safety), потом `POST /readings {kind: followup}` через `usePaidReading`:
 * есть кредит `followup` — списывается, нет — шторка пакета «5 уточнений» и оплата.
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
  const inputId = useId();
  const [open, setOpen] = useState(false);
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

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const t = draft.trim();
    if (t.length < QUESTION_MIN) {
      toast.show('Напиши уточнение чуть подробнее', 'error');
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

  if (!open) {
    if (q.isSuccess && left === 0 && list.length > 0) {
      return (
        <>
          <FollowupThread list={list} texts={texts} />
          <p className="caps caps-on-art m-0 text-center text-[10.5px]">
            к этому раскладу уточнения закончились
          </p>
        </>
      );
    }
    return (
      <>
        {list.length > 0 && <FollowupThread list={list} texts={texts} />}
        <Button
          variant="secondary"
          onClick={() => setOpen(true)}
          trailing={credits > 0 ? <Pill>кредит ×{credits}</Pill> : <PriceTag stars={PACK_STARS} />}
        >
          {list.length > 0 ? 'Уточнить ещё' : 'Уточнить'}
        </Button>
      </>
    );
  }

  return (
    <section aria-label="Уточнения к раскладу" className="flex flex-col gap-3">
      <div className="caps caps-on-art flex justify-between">
        <span>уточнения</span>
        <span aria-live="polite">
          осталось {left} из {FOLLOWUPS_PER_PARENT}
        </span>
      </div>
      <FollowupThread list={list} texts={texts} />
      {refused && (
        <SafetyRefusal
          message={refused.message}
          refusal={refused.refusal}
          crisis={refused.crisis}
        />
      )}
      {!crisis && left > 0 && (
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-2.5">
          <Card variant="solid" className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="caps text-ink-soft">
              уточнение
            </label>
            <textarea
              id={inputId}
              className="field-input min-h-[60px] resize-none"
              rows={2}
              maxLength={QUESTION_MAX}
              placeholder="А что будет, если я напишу первой?"
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
            />
          </Card>
          <Button
            type="submit"
            loading={busy}
            trailing={
              credits > 0 ? (
                <Pill className="bg-paper">кредит ×{credits}</Pill>
              ) : (
                <PriceTag stars={PACK_STARS} className="bg-paper" />
              )
            }
          >
            Спросить
          </Button>
          {credits === 0 && (
            <p className="caps caps-on-art m-0 text-center text-[10.5px]">
              {PACK_STARS} ★ за пакет из {FOLLOWUPS_PER_PARENT} уточнений
            </p>
          )}
        </form>
      )}
      {left === 0 && (
        <p className="caps caps-on-art m-0 text-center text-[10.5px]">
          к этому раскладу уточнения закончились
        </p>
      )}
      <PaywallSheet {...paywall.sheet} note="Пять уточнений: к этому раскладу или к следующим." />
    </section>
  );
}

function FollowupThread({
  list,
  texts,
}: {
  list: readonly Reading[];
  texts: Readonly<Record<string, string>>;
}) {
  if (list.length === 0) return null;
  return (
    <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
      {list.map((r) => (
        <li key={r.id} className="flex flex-col gap-2">
          {(texts[r.id] ?? r.question) && (
            <div className="ml-10 self-end rounded-[16px] rounded-br-[6px] bg-ink px-3.5 py-2.5 text-[15px] text-paper">
              {texts[r.id] ?? r.question}
            </div>
          )}
          <FollowupAnswer reading={r} />
        </li>
      ))}
    </ol>
  );
}

function FollowupAnswer({ reading }: { reading: Reading }) {
  const live = useLiveReading(reading);
  const out = live.reading?.output;
  const s = out ? sectionsFromOutput(out) : live.text ? splitStream(live.text) : null;
  const streaming = live.streaming && !out;
  return (
    <Card className="mr-6" aria-busy={streaming}>
      {live.failed ? (
        <p className="m-0 text-ink-soft">
          {live.error?.message ?? 'Ответ не дописался. Кредит за него уже вернулся.'}
        </p>
      ) : (
        <>
          {s?.title && (
            <h3 className="mb-1.5 font-display text-[22px] leading-[1.05] font-bold text-ink italic">
              {s.title}
            </h3>
          )}
          {s?.body ? (
            <StreamText text={s.body} streaming={streaming && s.section === 'body'} />
          ) : (
            <p className="typing-caret m-0 text-ink-soft">{streaming ? 'смотрим в карты' : ''}</p>
          )}
          {s?.advice && <p className="m-0 mt-2 font-semibold">{s.advice}</p>}
        </>
      )}
    </Card>
  );
}
