import { QUESTION_MIN } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { m } from 'framer-motion';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useInvalidateMe, useMe } from '../../app/me';
import { haptic } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { PriceTag } from '../../components/PriceTag';
import { ReadingSections } from '../../components/ReadingSections';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { TarotCard } from '../../components/TarotCard';
import { Pill } from '../../components/Tile';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { yesNoTile } from '../../lib/home';
import { newIdempotencyKey } from '../../lib/idempotency';
import { cardsFromInput, VERDICT_LABELS, verdictOf } from '../../lib/readings';
import { ASK_PATH } from '../paths';
import { stepFromError, YESNO_MAX, yesNoOffer, type YesNoOffer, type YesNoStep } from './flow';

/** Цена для показа до ответа сервера. В paywall и кнопке после вопроса цена с сервера. */
const CATALOG_STARS = getSku('yesno_extra').stars;

/**
 * Да или нет (docs/business-processes.md 2.3): короткий вопрос → `POST /questions` (safety и
 * проверка, что вопрос закрытый) → `POST /readings {kind: yesno}`: бесплатный на сегодня или
 * кредит `yesno`. Нет кредита (402) → заглушка paywall. Вердикт считает сервер.
 */
export function YesNo() {
  const me = useMe();
  const invalidateMe = useInvalidateMe();
  const navigate = useNavigate();
  const toast = useToast();
  const inputId = useId();
  const hintId = useId();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [step, setStep] = useState<YesNoStep>({ step: 'form' });
  const offer = useRef<YesNoOffer | null>(null);
  // Один ключ на вопрос: повтор после ошибки или оплаты не спишет второй кредит.
  const key = useRef<string>('');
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

  const create = (o: YesNoOffer) => {
    setStep({ step: 'creating' });
    api
      .createReading({ kind: 'yesno', question_id: o.questionId, idempotency_key: key.current })
      .then((res) => {
        setRevealed(false);
        setStep({ step: 'result', reading: res.reading });
        invalidateMe();
      })
      .catch((err: unknown) => {
        const next = stepFromError(err, o.stars);
        if (next.step === 'paywall') haptic.warning();
        setStep(next);
      });
  };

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
        const o = yesNoOffer(res);
        offer.current = o;
        if (!o) {
          setStep({ step: 'not_yesno' });
          return;
        }
        key.current = newIdempotencyKey();
        create(o);
      })
      .catch((err: unknown) => setStep(stepFromError(err, CATALOG_STARS)));
  };

  const again = () => {
    setText('');
    setAsked('');
    offer.current = null;
    setStep({ step: 'form' });
  };

  const busy = step.step === 'asking' || step.step === 'creating';
  const onForm = step.step === 'form' || busy || step.step === 'paywall';

  return (
    <Screen veil="dim">
      <header className="mt-1">
        <div className="caps caps-on-art">да или нет · одна карта</div>
        <h1 className="title-on-art mt-1 text-[38px]">
          {onForm ? 'спроси коротко' : asked ? `«${asked}»` : 'да или нет'}
        </h1>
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
        <div role="alert" className="flex flex-1 flex-col gap-3.5">
          <Card label="тут остановимся">
            {step.refusal ? (
              <div className="flex flex-col gap-2.5">
                {step.refusal.paragraphs.map((p, i) => (
                  <p key={i} className="m-0">
                    {p}
                  </p>
                ))}
              </div>
            ) : (
              <p className="m-0">{step.message}</p>
            )}
          </Card>
          <Button onClick={again}>Другой вопрос</Button>
          <Button variant="secondary" onClick={() => void navigate('/')}>
            На главную
          </Button>
        </div>
      )}

      {step.step === 'error' && (
        <div role="alert" className="flex flex-1 flex-col gap-3.5">
          <Card label={step.error.kind === 'network' ? 'проверь интернет' : 'что случилось'}>
            <p className="m-0">{step.error.message}</p>
          </Card>
          <Button
            onClick={() => {
              const o = offer.current;
              if (o) create(o);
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
                  className="title-on-art text-center font-display text-[46px] leading-none font-bold italic"
                  aria-label={`Ответ: ${VERDICT_LABELS[verdict]}`}
                >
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

      <Sheet
        open={step.step === 'paywall'}
        onClose={() => setStep({ step: 'form' })}
        caption="покупка в telegram stars"
        title="ещё один ответ"
      >
        {step.step === 'paywall' && (
          <>
            <div className="text-center font-display text-[52px] leading-none font-bold text-gold italic">
              {step.stars} ★
            </div>
            <p className="m-0 text-center text-[13px] text-ink-soft">
              Бесплатный ответ на сегодня уже был. Следующий бесплатный завтра.
            </p>
            <Button onClick={() => toast.show('Оплата подключится совсем скоро')}>
              Оплатить {step.stars} ★
            </Button>
            <Button variant="secondary" onClick={() => setStep({ step: 'form' })}>
              Не сейчас
            </Button>
          </>
        )}
      </Sheet>
    </Screen>
  );
}
