import type { Reading } from '@ezokot/contracts';
import { m } from 'framer-motion';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import type { LiveReading } from '../../api/live';
import { Inset, Label } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { ChartWheel } from '../../components/ChartWheel';
import { Stamp, Tag } from '../../components/marks';
import { ReadingSections } from '../../components/ReadingSections';
import {
  horaryFailureOf,
  horaryVerdictOf,
  momentLabel,
  testimoniesFromInput,
  timingOf,
  verdictLabelOf,
  wheelFromInput,
  type TestimonyView,
} from '../../lib/horary';
import { cx } from '../../lib/cx';
import { S } from '../../lib/text';
import { ASK_PATH } from '../paths';
import { useShareReading } from '../share/useShareReading';

export interface HoraryResultProps {
  reading: Reading;
  live: LiveReading;
  /** Только что создан: колесо строится с анимацией. */
  fresh: boolean;
  tz?: string;
}

/** Пока колесо строится, вердикт и текст ждут, с. */
const REVEAL_AFTER_S = 2.4;

/**
 * Ответ звёзд: колесо карты, крупный вердикт движка, срок, свидетельства человеческим языком в
 * раскрывающемся списке и текст стримом. Вердикт и срок считает сервер (`core/horary`), LLM
 * только пересказывает. Небо не ответило (`unclear`): вопрос вернулся в запас, об этом сказано
 * прямо и ничего не продаётся.
 */
export function HoraryResult({ reading: r, live, fresh, tz }: HoraryResultProps) {
  const navigate = useNavigate();
  const share = useShareReading();
  const chart = live.chart ?? wheelFromInput(r.input);
  const failure = horaryFailureOf(r.input);
  const verdict = horaryVerdictOf(r, chart);
  const label = verdictLabelOf(r, chart);
  const unclear = verdict === 'unclear';
  const refunded = r.output?.refunded === true;
  const timing = timingOf(r);
  const testimonies = testimoniesFromInput(r.input);
  const delay = fresh && chart ? REVEAL_AFTER_S : 0;
  const when = chart ? momentLabel(chart.moment_utc, tz) : momentLabel(r.created_at, tz);
  const city = chart?.city.name_ru;

  if (failure || (live.failed && !chart)) {
    return (
      <div role="alert" className="mt-5 flex flex-1 flex-col gap-3.5">
        <Inset label="звёзды не ответили">
          <p>{failure?.message ?? live.error?.message ?? S.errors.reading_failed}</p>
        </Inset>
        <Button variant="secondary" onClick={() => void navigate('/')}>
          {S.reading.back_to_leaf}
        </Button>
      </div>
    );
  }

  return (
    <>
      {chart && (
        <ChartWheel
          chart={chart}
          instant={!fresh}
          className="mx-auto mt-3 w-full max-w-[350px] shrink-0"
        />
      )}
      <m.div
        className="flex flex-1 flex-col"
        initial={delay ? { opacity: 0, y: 10 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut', delay }}
      >
        <section className="mt-3 shrink-0">
          <Label>
            Ответ звёзд{when ? ` · ${when}` : ''}
            {city ? `, ${city}` : ''}
          </Label>
          {label && (
            <div className="mt-1 font-serif text-[66px] leading-[66px] font-bold">
              <span className="sr-only">Ответ: </span>
              {label}
            </div>
          )}
          {unclear ? (
            <p className="mt-2 font-serif text-[19px] leading-[25px] italic">
              Небо на этот вопрос сейчас молчит.
            </p>
          ) : (
            timing && (
              <p className="mt-2 font-serif text-[19px] leading-[25px] italic">
                {capitalize(timing.text_ru)}
              </p>
            )
          )}
        </section>
        {unclear && refunded && (
          <section
            role="status"
            className="mt-4 flex shrink-0 gap-3 border border-ink bg-field p-4"
          >
            <Stamp name="stars" size={34} />
            <div className="min-w-0">
              <Tag>вопрос вернулся в запас</Tag>
              <p className="reading mt-1">
                За молчание неба мы не берём. Спроси снова, когда захочешь.
              </p>
            </div>
          </section>
        )}
        {testimonies.length > 0 && (
          <Testimonies items={testimonies} title={unclear ? 'Почему так' : undefined} />
        )}
        {live.failed ? (
          <Inset label="что случилось" role="alert" className="mt-5">
            <p>{live.error?.message ?? S.errors.reading_failed}</p>
          </Inset>
        ) : (
          <ReadingSections
            output={r.output}
            text={live.text}
            streaming={live.streaming}
            bodyLabel="Что говорят звёзды"
            waitingLabel={S.reading.generating_horary}
            showTitle={false}
            showQuote={!unclear}
          />
        )}
        <section className="mt-[22px] flex shrink-0 flex-col gap-2.5 pb-2">
          {unclear ? (
            <>
              <Button onClick={() => void navigate('/')}>{S.reading.back_to_leaf}</Button>
              <Button variant="secondary" onClick={() => void navigate(ASK_PATH)}>
                {S.reading.new_question}
              </Button>
            </>
          ) : (
            <>
              {r.status === 'done' && r.output && (
                <Button onClick={() => share.open(r.id, 'horary')}>В сторис</Button>
              )}
              <Button variant="secondary" onClick={() => void navigate(ASK_PATH)}>
                {S.reading.new_question}
              </Button>
            </>
          )}
          <p className="note text-center">Один и тот же вопрос разбираем раз в сутки.</p>
        </section>
      </m.div>
      {share.elements}
    </>
  );
}

const STANCE_MARK: Record<TestimonyView['stance'], string> = {
  positive: '+',
  negative: '−',
  neutral: '·',
};

/** «Почему звёзды так считают»: свёрнуто по умолчанию, справочные (кто есть кто) первыми. */
function Testimonies({ items, title }: { items: TestimonyView[]; title?: string }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <section className="mt-4 shrink-0 border-y border-ink">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="flex h-12 w-full cursor-pointer items-center justify-between gap-2 border-0 bg-transparent p-0 text-left font-serif text-[19px] leading-6 text-ink"
      >
        {title ?? 'Почему звёзды так считают'}
        <span aria-hidden className="font-sans text-[20px] leading-none">
          {open ? '−' : '+'}
        </span>
      </button>
      {open && (
        <ul id={listId} className="m-0 flex list-none flex-col gap-3 p-0 pb-3.5">
          {items.map((t) => (
            <li key={t.id} className="grid grid-cols-[22px_1fr] items-start gap-2.5">
              <span
                aria-hidden
                className={cx(
                  'mt-0.5 flex size-[22px] items-center justify-center rounded-full border text-[14px] leading-none font-semibold',
                  t.stance === 'positive' ? 'border-blue text-blue' : 'border-ink text-ink',
                  t.reference && 'border-hair-strong text-grey',
                )}
              >
                {STANCE_MARK[t.stance]}
              </span>
              <span className={cx('small', t.reference && 'text-grey')}>
                <span className={cx('font-semibold', t.stance === 'positive' && 'text-blue')}>
                  {t.stance === 'positive' ? 'За. ' : t.stance === 'negative' ? 'Против. ' : ''}
                </span>
                {t.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
