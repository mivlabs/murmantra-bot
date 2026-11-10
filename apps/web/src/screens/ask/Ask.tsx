import { QUESTION_MAX, QUESTION_MIN, type ReadingKind } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useMe } from '../../app/me';
import { usePaidReading } from '../../app/paid';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { PriceTag } from '../../components/PriceTag';
import { Screen } from '../../components/Screen';
import { Pill } from '../../components/Tile';
import { useToast } from '../../components/Toast';
import { cx } from '../../lib/cx';
import { toPortraitError } from '../portrait/flow';
import { readingNavState } from '../paths';
import {
  ASK_EXAMPLES,
  askButtonLabel,
  askStepFromError,
  optionViews,
  questionsWord,
  type AskOptionView,
  type AskStep,
} from './flow';
import { useHoraryAsk } from '../horary/useHoraryAsk';
import { SafetyRefusal } from './SafetyRefusal';

const HORARY_STARS = getSku('horary1').stars;

/**
 * «Задать вопрос» (docs/business-processes.md 2.1а): свободный вопрос → `POST /questions`
 * (safety, классификация) → выбор ответа из `options` с ценами сервера → платный флоу 2.4
 * через `usePaidReading` → экран расклада. Хорар через `useHoraryAsk` (город, шторка 1 или 3).
 */
export function Ask() {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const paid = usePaidReading();
  const horary = useHoraryAsk();
  const inputId = useId();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [step, setStep] = useState<AskStep>({ step: 'form' });
  const [picked, setPicked] = useState<ReadingKind | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (q.length < QUESTION_MIN) {
      toast.show('Напиши вопрос чуть подробнее', 'error');
      return;
    }
    setAsked(q);
    setStep({ step: 'asking' });
    api
      .ask(q)
      .then((res) => {
        setPicked(res.options[0]?.kind ?? 'horary');
        setStep({ step: 'options', res });
      })
      .catch((err: unknown) => setStep(askStepFromError(err)));
  };

  const options =
    step.step === 'options' ? optionViews(step.res, me.data?.balances, HORARY_STARS) : [];
  const chosen = options.find((o) => o.kind === picked) ?? options[0] ?? null;

  const go = async (o: AskOptionView) => {
    if (step.step !== 'options') return;
    if (!o.available) {
      toast.show('Сейчас звёзды не отвечают, попробуй чуть позже');
      return;
    }
    if (o.kind === 'horary') {
      await horary.ask(step.res.question_id);
      return;
    }
    if (o.kind !== 'yesno' && o.kind !== 'tarot3' && o.kind !== 'tarot5') return;
    const out = await paid.run({ kind: o.kind, question_id: step.res.question_id });
    if (!out) return;
    if (out.status === 'created') {
      void navigate(`/readings/${out.reading.id}`, {
        replace: true,
        state: readingNavState({ fresh: true }),
      });
    } else if (out.status === 'error') {
      toast.show(toPortraitError(out.error).message, 'error');
    }
  };

  const reset = () => {
    setStep({ step: 'form' });
    setPicked(null);
  };

  const onForm = step.step === 'form' || step.step === 'asking';

  return (
    <Screen veil="dim">
      <header className="mt-1">
        {!onForm && !(step.step === 'refused' && step.crisis) && (
          <div className="caps caps-on-art">твой вопрос</div>
        )}
        {/* Кризисный текст не повторяем крупным заголовком. */}
        {!(step.step === 'refused' && step.crisis) && (
          <h1 className="title-on-art mt-1 text-[38px]">
            {onForm ? 'о чём спросим?' : `«${asked}»`}
          </h1>
        )}
      </header>

      {onForm && (
        <form className="flex flex-1 flex-col gap-3.5" onSubmit={submit}>
          <Card variant="solid" className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="caps text-ink-soft">
              твой вопрос
            </label>
            <textarea
              id={inputId}
              className="field-input min-h-[96px] resize-none"
              rows={3}
              maxLength={QUESTION_MAX}
              placeholder="Напиши, что тебя волнует"
              value={text}
              disabled={step.step === 'asking'}
              onChange={(e) => setText(e.target.value)}
            />
          </Card>
          <div className="flex flex-wrap gap-2" aria-label="Примеры вопросов">
            {ASK_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className="cursor-pointer rounded-full border border-line bg-[#FAF5EAE6] px-3 py-1.5 text-[13px] font-semibold text-ink backdrop-blur-[8px]"
                onClick={() => setText(ex)}
              >
                {ex}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <Button type="submit" size="lg" loading={step.step === 'asking'}>
            Дальше
          </Button>
          <p className="caps caps-on-art m-0 text-center text-[10.5px]">
            расклад выберешь на следующем шаге
          </p>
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
        <div role="alert" className="flex flex-1 flex-col gap-3.5">
          <Card label={step.error.kind === 'network' ? 'проверь интернет' : 'что случилось'}>
            <p className="m-0">{step.error.message}</p>
          </Card>
          <Button onClick={reset}>Попробовать ещё раз</Button>
        </div>
      )}

      {step.step === 'options' && (
        <div className="flex flex-1 flex-col gap-3">
          <div className="caps caps-on-art">как ответить</div>
          <div role="radiogroup" aria-label="Как ответить" className="flex flex-col gap-3">
            {options.map((o) => (
              <OptionCard
                key={o.kind}
                option={o}
                selected={chosen?.kind === o.kind}
                onSelect={() => setPicked(o.kind)}
              />
            ))}
          </div>
          <div className="flex-1" />
          {chosen && (
            <Button
              size="lg"
              variant={chosen.premium ? 'premium' : 'primary'}
              loading={paid.busy || horary.busy}
              onClick={() => void go(chosen)}
            >
              {askButtonLabel(chosen)}
            </Button>
          )}
          <Button variant="secondary" disabled={paid.busy || horary.busy} onClick={reset}>
            Изменить вопрос
          </Button>
        </div>
      )}
      {horary.elements}
    </Screen>
  );
}

function OptionCard({
  option: o,
  selected,
  onSelect,
}: {
  option: AskOptionView;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cx(
        'paper-card grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3.5 text-left text-ink transition-[box-shadow,background-color] duration-200',
        selected && 'border-solid border-gold! bg-[#FFF8EC] shadow-[0_0_0_3px_#9C7A3C33]',
        o.premium &&
          !selected &&
          'border-solid border-gold/60 shadow-[0_8px_30px_-8px_rgb(227_194_122/0.75)]',
      )}
    >
      <span className="font-display text-[28px] leading-none font-bold italic">
        {o.title}
        {o.premium && (
          <span className="ml-2 align-[6px]">
            <Pill>точно</Pill>
          </span>
        )}
      </span>
      <span className="row-span-2 self-center">
        {o.free ? (
          <Pill>бесплатно</Pill>
        ) : o.credits > 0 ? (
          <Pill>кредит ×{o.credits}</Pill>
        ) : (
          <PriceTag stars={o.stars} size="inline" />
        )}
      </span>
      <span className="text-[13px] text-ink-soft">
        {o.subtitle}
        {o.premium && o.credits > 0 && (
          <span className="mt-0.5 block font-semibold text-gold-text">
            у тебя {questionsWord(o.credits)} звёздам
          </span>
        )}
      </span>
    </button>
  );
}
