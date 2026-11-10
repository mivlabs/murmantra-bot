import { QUESTION_MIN } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { m } from 'framer-motion';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { PaywallSheet } from '../../components/PaywallSheet';
import { PriceTag } from '../../components/PriceTag';
import { ReadingSections } from '../../components/ReadingSections';
import { Screen } from '../../components/Screen';
import { TarotCard } from '../../components/TarotCard';
import { Pill } from '../../components/Tile';
import { useToast } from '../../components/Toast';
import { useShareReading } from '../share/useShareReading';
import { track } from '../../lib/analytics';
import { yesNoTile } from '../../lib/home';
import { cardsFromInput, VERDICT_LABELS, verdictOf } from '../../lib/readings';
import { SafetyRefusal } from '../ask/SafetyRefusal';
import { ASK_PATH } from '../paths';
import { stepFromError, YESNO_MAX, yesNoOffer, type YesNoOffer, type YesNoStep } from './flow';

/** Цена для показа до ответа сервера. В paywall и кнопке после вопроса цена с сервера. */
const CATALOG_STARS = getSku('yesno_extra').stars;

/**
 * Да или нет (docs/business-processes.md 2.3): короткий вопрос → `POST /questions` (safety и
 * проверка, что вопрос закрытый) → `POST /readings {kind: yesno}`: бесплатный на сегодня или
 * кредит `yesno`. Нет кредита (402) → шторка и оплата через `usePaidReading`. Вердикт считает сервер.
 */
export function YesNo() {
  const me = useMe();
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  const navigate = useNavigate();
  const toast = useToast();
  const share = useShareReading();
  const inputId = useId();
  const hintId = useId();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [step, setStep] = useState<YesNoStep>({ step: 'form' });
  const offer = useRef<YesNoOffer | null>(null);
  /** Текст, для которого получен `offer`: тот же вопрос после отказа от оплаты не создаёт новый question_id. */
  const offerText = useRef<string | null>(null);
  const [revealed, setRevealed] = useState(false);

  const reading = step.step === 'result' ? step.reading : null;
  const live = useLiveReading(reading);
  const card = cardsFromInput(reading?.input)[0] ?? null;
  const verdict = verdictOf(live.reading);
  const tile = yesNoTile(me.data, CATALOG_STARS);
  const doneId = live.reading?.output ? live.reading.id : null;

  useEffect(() => {
    if (doneId && live.reading?.source === 'free') {
      track('free_result_viewed', { kind: 'yesno' }, `free_result_viewed:${doneId}`);
    }
  }, [doneId, live.reading?.source]);

  // Ключ идемпотентности на вопрос хранит usePaidReading: повтор после ошибки или оплаты
  // не спишет второй кредит.
  const create = async (o: YesNoOffer) => {
    setStep({ step: 'creating' });
    const out = await paid.run(
      { kind: 'yesno', question_id: o.questionId },
      { confirm: paywall.confirm },
    );
    if (!out) return;
    if (out.status === 'created') {
      setRevealed(false);
      setStep({ step: 'result', reading: out.reading });
    } else if (out.status === 'error') {
      setStep(stepFromError(out.error));
    } else {
      // Отказалась от оплаты или оплата не дошла: остаёмся на форме с тем же вопросом.
      setStep({ step: 'form' });
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (q.length < QUESTION_MIN) {
      toast.show('Напиши вопрос чуть подробнее', 'error');
      return;
    }
    setAsked(q);
    // Тот же текст после неуспешной попытки: тот же question_id и тот же ключ намерения,
    // иначе после оплаты без кредита открылся бы второй инвойс.
    if (offer.current && offerText.current === q) {
      void create(offer.current);
      return;
    }
    setStep({ step: 'asking' });
    api
      .ask(q)
      .then((res) => {
        const o = yesNoOffer(res);
        offer.current = o;
        offerText.current = o ? q : null;
        if (!o) {
          setStep({ step: 'not_yesno' });
          return;
        }
        void create(o);
      })
      .catch((err: unknown) => setStep(stepFromError(err)));
  };

  const again = () => {
    setText('');
    setAsked('');
    offer.current = null;
    offerText.current = null;
    setStep({ step: 'form' });
  };

  const busy = step.step === 'asking' || step.step === 'creating';
  const onForm = step.step === 'form' || busy;

  return (
    <Screen veil="dim">
      <header className="mt-1">
        <div className="caps caps-on-art">да или нет · одна карта</div>
        {/* Кризисный текст не повторяем крупным заголовком с вопросом. */}
        {!(step.step === 'refused' && step.crisis) && (
          <h1 className="title-on-art mt-1 text-[38px]">
            {onForm ? 'спроси коротко' : asked ? `«${asked}»` : 'да или нет'}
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
              className="field-input min-h-[70px] resize-none"
              rows={2}
              maxLength={YESNO_MAX}
              placeholder="Он напишет мне на этой неделе?"
              aria-describedby={hintId}
              value={text}
              disabled={busy}
              onChange={(e) => setText(e.target.value)}
            />
            <p id={hintId} className="m-0 text-[13px] text-ink-soft">
              Вопрос, на который можно ответить «да» или «нет». Одна карта, короткий ответ.
            </p>
          </Card>
          <div className="flex-1" />
          <Button
            type="submit"
            size="lg"
            loading={busy}
            trailing={
              tile.state === 'free' ? (
                <Pill>бесплатно</Pill>
              ) : tile.state === 'credit' ? (
                <Pill>кредит</Pill>
              ) : tile.state === 'paid' ? (
                <PriceTag stars={tile.stars} className="bg-paper" />
              ) : undefined
            }
          >
            Спросить
          </Button>
          <p className="caps caps-on-art m-0 text-center text-[10.5px]">
            один бесплатный ответ в сутки
          </p>
        </form>
      )}

      {step.step === 'not_yesno' && (
        <div className="flex flex-1 flex-col gap-3.5">
          <Card label="этот вопрос шире">
            <p className="m-0">
              На него не ответишь одним «да» или «нет». Переформулируй коротко: «Стоит ли…?»,
              «Получится ли…?», или задай его целиком, там подберём расклад.
            </p>
          </Card>
          <Button onClick={() => setStep({ step: 'form' })}>Переформулировать</Button>
          <Button variant="secondary" onClick={() => void navigate(ASK_PATH)}>
            Задать вопрос целиком
          </Button>
        </div>
      )}

      {step.step === 'refused' && (
        <SafetyRefusal
          message={step.message}
          refusal={step.refusal}
          crisis={step.crisis}
          onAgain={again}
          onHome={() => void navigate('/')}
        />
      )}

      {step.step === 'error' && (
        <div role="alert" className="flex flex-1 flex-col gap-3.5">
          <Card label={step.error.kind === 'network' ? 'проверь интернет' : 'что случилось'}>
            <p className="m-0">{step.error.message}</p>
          </Card>
          <Button
            onClick={() => {
              const o = offer.current;
              if (o) void create(o);
              else setStep({ step: 'form' });
            }}
          >
            Попробовать ещё раз
          </Button>
        </div>
      )}

      {step.step === 'result' && (
        <>
          <div className="flex justify-center">
            <TarotCard
              className="w-[min(170px,46%)]"
              card={card}
              flipped
              delay={0.35}
              onRevealed={() => setRevealed(true)}
            />
          </div>
          {revealed && (
            <m.div
              className="flex flex-col gap-3.5"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
            >
              {verdict && (
                <div
                  role="status"
                  className="title-on-art text-center font-display text-[46px] leading-none font-bold italic"
                >
                  <span className="sr-only">Ответ: </span>
                  {VERDICT_LABELS[verdict]}
                </div>
              )}
              {live.failed ? (
                <Card label="что случилось">
                  <p className="m-0">
                    {live.error?.message ??
                      'Ответ не дописался. Если тратился кредит, он уже вернулся.'}
                  </p>
                </Card>
              ) : (
                <ReadingSections
                  output={live.reading?.output}
                  text={live.text}
                  streaming={live.streaming}
                  showQuote={false}
                />
              )}
              {live.reading?.output && (
                <Button onClick={() => live.reading && share.open(live.reading.id, 'yesno')}>
                  В сторис
                </Button>
              )}
              {(live.reading?.output || live.failed) && (
                <div className="flex gap-2.5 [&>*]:flex-1">
                  <Button variant="secondary" onClick={() => void navigate('/')}>
                    На главную
                  </Button>
                  <Button onClick={again}>Спросить ещё</Button>
                </div>
              )}
            </m.div>
          )}
        </>
      )}

      {share.elements}
      <PaywallSheet
        {...paywall.sheet}
        title="ещё один ответ"
        note="Бесплатный ответ на сегодня уже был. Следующий бесплатный завтра."
      />
    </Screen>
  );
}
