import { QUESTION_MAX, QUESTION_MIN, type ReadingKind } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiRequestError } from '../../api/client';
import { useLeaf } from '../../app/leaf';
import { useMe } from '../../app/me';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { Inset } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { Price, Tag } from '../../components/marks';
import { Option } from '../../components/Option';
import { PaywallSheet } from '../../components/PaywallSheet';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { dateLabel } from '../../lib/day';
import { fill, S } from '../../lib/text';
import { useHoraryAsk } from '../horary/useHoraryAsk';
import { readingNavState } from '../paths';
import { toPortraitError } from '../portrait/flow';
import { takeAskDraft } from './draft';
import {
  ASK_EXAMPLES,
  askButton,
  askStepFromError,
  defaultOption,
  optionViews,
  type AskOptionView,
  type AskStep,
} from './flow';
import { SafetyRefusal } from './SafetyRefusal';

const HORARY_STARS = getSku('horary1').stars;

/**
 * Оборот листка, «Как ответить» (docs/business-processes.md 2.1а): свободный вопрос →
 * `POST /questions` (safety, классификация) → лесенка ответов с ценами сервера: одна карта
 * бесплатно раз в день, три карты, пять карт, звёзды. Платные ступени идут через
 * `usePaidReading` (талон покупки с пакетами), звёзды через `useHoraryAsk` (город, талон).
 */
export function Ask() {
  const me = useMe();
  const leaf = useLeaf(me.data?.tz);
  const navigate = useNavigate();
  const toast = useToast();
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  const horary = useHoraryAsk();
  const inputId = useId();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [step, setStep] = useState<AskStep>({ step: 'form' });
  const [picked, setPicked] = useState<ReadingKind | null>(null);
  const yesnoFree = me.data?.limits?.yesno_free;
  const where = leaf.data
    ? fill(S.reading.reverse_label, { date: dateLabel(leaf.data.today.date) })
    : 'Оборот';

  const send = (raw: string) => {
    const q = raw.trim();
    if (q.length < QUESTION_MIN) {
      toast.show('Напиши вопрос чуть подробнее.', 'error');
      return;
    }
    setAsked(q);
    setStep({ step: 'asking' });
    api
      .ask(q)
      .then((res) => {
        const views = optionViews(res, me.data?.balances, HORARY_STARS, yesnoFree);
        setPicked(defaultOption(views));
        track('ladder_shown', {
          options: views.filter((o) => o.available).map((o) => o.kind),
        });
        setStep({ step: 'options', res });
      })
      .catch((err: unknown) => setStep(askStepFromError(err)));
  };

  // Вопрос набран на листке: сразу отправляем его на разбор.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const draft = takeAskDraft();
    if (!draft) return;
    setText(draft);
    send(draft);
    // Только при первом показе экрана: черновик забирается один раз.
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(text);
  };

  const options =
    step.step === 'options'
      ? optionViews(step.res, me.data?.balances, HORARY_STARS, yesnoFree)
      : [];
  const chosen = options.find((o) => o.kind === picked && o.available) ?? null;

  const go = async (o: AskOptionView) => {
    if (step.step !== 'options' || !o.available) return;
    track('ladder_selected', { tier: o.kind });
    if (o.kind === 'horary') {
      await horary.ask(step.res.question_id);
      return;
    }
    if (o.kind !== 'yesno' && o.kind !== 'tarot3' && o.kind !== 'tarot5') return;
    const out = await paid.run(
      { kind: o.kind, question_id: step.res.question_id },
      // Три карты продаются пакетами: талон с выбором. У пяти карт цена уже на кнопке.
      o.kind === 'tarot3' ? { confirm: paywall.confirm } : undefined,
    );
    if (!out) return;
    if (out.status === 'created') {
      if (out.duplicate) track('dup_question_shown', { kind: o.kind });
      void navigate(`/readings/${out.reading.id}`, {
        replace: true,
        state: readingNavState(out.duplicate ? { repeat: true } : { fresh: true }),
      });
    } else if (out.status === 'error') {
      // Одна карта на сегодня уже была (другая вкладка, устаревший `/me`).
      if (out.error instanceof ApiRequestError && out.error.code === 'limit_reached') {
        toast.show(S.limits.yesno_used);
        void me.refetch();
      } else toast.show(toPortraitError(out.error).message, 'error');
    }
  };

  const reset = () => {
    setStep({ step: 'form' });
    setPicked(null);
  };

  const onForm = step.step === 'form' || step.step === 'asking';
  const button = chosen ? askButton(chosen) : null;
  const busy = paid.busy || horary.busy;

  return (
    <Screen where={where} className="pb-1.5">
      {onForm && (
        <form className="flex flex-1 flex-col" onSubmit={submit}>
          <section className="mt-4 shrink-0">
            <div className="label">{S.ladder.your_question}</div>
            <h1 className="title">О чём спросим?</h1>
          </section>
          <section className="mt-3.5 shrink-0">
            <label htmlFor={inputId} className="sr-only">
              {S.ladder.your_question}
            </label>
            <textarea
              id={inputId}
              className="block h-[148px] w-full resize-none rounded-none border-[1.5px] border-ink bg-field px-4 py-3.5 font-serif text-[21px] leading-[27px] text-ink outline-none"
              rows={4}
              maxLength={QUESTION_MAX}
              placeholder="Напиши, что тебя волнует"
              value={text}
              disabled={step.step === 'asking'}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <span className="note">Чем конкретнее вопрос, тем понятнее ответ.</span>
              <span className="note font-semibold tabular-nums">
                {text.length} / {QUESTION_MAX}
              </span>
            </div>
          </section>
          <section className="mt-[22px] shrink-0">
            <div className="label border-b border-ink pb-1.5">Или начни с готового</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {ASK_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="h-10 cursor-pointer rounded-[20px] border border-ink bg-transparent px-4 font-serif text-[17px] leading-[22px] whitespace-nowrap text-ink italic active:bg-field"
                  onClick={() => setText(ex)}
                >
                  {ex}
                </button>
              ))}
            </div>
          </section>
          <div className="mt-auto shrink-0 pt-5">
            <Button type="submit" loading={step.step === 'asking'}>
              Дальше
            </Button>
            <div className="label mt-3 text-center">Как ответить, выберешь на следующем шаге</div>
          </div>
        </form>
      )}

      {step.step === 'refused' && (
        <SafetyRefusal
          message={step.message}
          refusal={step.refusal}
          crisis={step.crisis}
          onAgain={() => {
            setText('');
            reset();
          }}
          onHome={() => void navigate('/')}
        />
      )}

      {step.step === 'error' && (
        <div role="alert" className="mt-4 flex flex-1 flex-col gap-3.5">
          <Inset label={step.error.kind === 'network' ? 'проверь интернет' : 'что случилось'}>
            <p>{step.error.message}</p>
          </Inset>
          <Button onClick={reset}>Попробовать ещё раз</Button>
        </div>
      )}

      {step.step === 'options' && (
        <>
          <section className="mt-4 shrink-0">
            <div className="flex items-baseline justify-between">
              <div className="label">{S.ladder.your_question}</div>
              <button
                type="button"
                disabled={busy}
                onClick={reset}
                className="nav-text cursor-pointer border-0 bg-transparent p-0 underline underline-offset-[3px]"
              >
                Изменить
              </button>
            </div>
            <h1 className="question mt-1.5">«{asked}»</h1>
          </section>
          <section className="mt-[18px] shrink-0">
            <div className="label border-b border-ink pb-1.5">{S.ladder.how}</div>
            <div role="radiogroup" aria-label={S.ladder.how} className="mt-3 flex flex-col gap-2">
              {options.map((o) => (
                <Option
                  key={o.kind}
                  title={o.title}
                  badge={
                    o.premium ? (
                      <Tag tone="blue" className="text-[10.5px]! tracking-[0.1em]!">
                        {S.ladder.stars_tag}
                      </Tag>
                    ) : undefined
                  }
                  sub={o.subtitle}
                  right={<OptionRight option={o} />}
                  selected={chosen?.kind === o.kind}
                  disabled={!o.available || busy}
                  onSelect={() => setPicked(o.kind)}
                />
              ))}
            </div>
          </section>
          <div className="mt-auto shrink-0 pt-5">
            {chosen && button ? (
              <>
                <Button price={button.price} loading={busy} onClick={() => void go(chosen)}>
                  {button.label}
                </Button>
                <div className="label mt-3 text-center">{button.note}</div>
              </>
            ) : (
              <div className="label text-center">Выбери, как ответить</div>
            )}
          </div>
        </>
      )}
      {horary.elements}
      <PaywallSheet {...paywall.sheet} note="Было, сейчас, будет: расклад на твой вопрос." />
    </Screen>
  );
}

function OptionRight({ option: o }: { option: AskOptionView }) {
  if (!o.available) {
    return o.kind === 'yesno' ? (
      <span className="font-serif text-[16px] leading-5 text-off-text italic">завтра</span>
    ) : null;
  }
  if (o.free) return <Tag>{S.ladder.one_tag}</Tag>;
  if (o.credits > 0) return <Tag tone="blue">{fill(S.home.stock_pill, { n: o.credits })}</Tag>;
  return <Price stars={o.stars} size={15} />;
}
