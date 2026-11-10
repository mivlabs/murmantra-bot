import type { Reading } from '@ezokot/contracts';
import { m } from 'framer-motion';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import type { LiveReading } from '../../api/live';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChartWheel } from '../../components/ChartWheel';
import { ReadingSections } from '../../components/ReadingSections';
import {
  horaryFailureOf,
  momentLabel,
  testimoniesFromInput,
  timingOf,
  verdictLabelOf,
  wheelFromInput,
  type TestimonyView,
} from '../../lib/horary';
import { cx } from '../../lib/cx';
import { useShareReading } from '../share/useShareReading';

export interface HoraryResultProps {
  reading: Reading;
  live: LiveReading;
  /** Только что создан: колесо строится с анимацией. */
  fresh: boolean;
  /** Тот же вопрос за сутки: сервер вернул прошлый ответ. */
  repeat: boolean;
  tz?: string;
}

/** Пока колесо строится, вердикт и текст ждут, с. */
const REVEAL_AFTER_S = 2.4;

/**
 * Ответ хорара (концепт v6, `#s-horary`): колесо карты, крупный вердикт движка, срок,
 * свидетельства человеческим языком в раскрывающемся блоке, текст стримом и совет.
 * Вердикт и срок считает сервер (`core/horary`), LLM только пересказывает.
 */
export function HoraryResult({ reading: r, live, fresh, repeat, tz }: HoraryResultProps) {
  const navigate = useNavigate();
  const share = useShareReading();
  const chart = live.chart ?? wheelFromInput(r.input);
  const failure = horaryFailureOf(r.input);
  const verdict = verdictLabelOf(r, chart);
  const timing = timingOf(r);
  const testimonies = testimoniesFromInput(r.input);
  const delay = fresh && chart ? REVEAL_AFTER_S : 0;
  const when = chart ? momentLabel(chart.moment_utc, tz) : momentLabel(r.created_at, tz);
  const city = chart?.city.name_ru.toLowerCase();

  if (failure || (live.failed && !chart)) {
    return (
      <div role="alert" className="flex flex-col gap-3.5">
        <Card label="звёзды не ответили">
          <p className="m-0">
            {failure?.message ??
              live.error?.message ??
              'Карта не построилась. Если тратился кредит, он уже вернулся на баланс.'}
          </p>
        </Card>
        <Button variant="secondary" onClick={() => void navigate('/')}>
          На главную
        </Button>
      </div>
    );
  }

  return (
    <>
      {repeat && (
        <Card variant="solid" label="звёзды уже ответили на это сегодня" role="status">
          <p className="m-0 text-[14px]">
            Один вопрос, одна карта: вот ответ, который они дали. Кредит не потратился, а спросить
            заново можно через сутки.
          </p>
        </Card>
      )}
      {chart && <ChartWheel chart={chart} instant={!fresh} className="-mx-1 w-[calc(100%+8px)]" />}
      <m.div
        className="flex flex-col gap-3.5"
        initial={delay ? { opacity: 0, y: 10 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut', delay }}
      >
        <Card variant="solid" className="flex flex-col gap-2.5">
          <div className="caps text-gold-text">
            ответ звёзд{when ? ` · ${when}` : ''}
            {city ? `, ${city}` : ''}
          </div>
          {verdict && (
            <div className="text-center font-display text-[46px] leading-none font-bold text-ink italic">
              <span className="sr-only">Ответ: </span>
              {verdict.toLowerCase()}
            </div>
          )}
          {timing && (
            <p className="m-0 text-center text-[14px] font-semibold text-ink-soft">
              {capitalize(timing.text_ru)}
            </p>
          )}
          {testimonies.length > 0 && <Testimonies items={testimonies} />}
        </Card>
        {live.failed ? (
          <Card label="что случилось">
            <p className="m-0">
              {live.error?.message ??
                'Текст не дописался. Если тратился кредит, он уже вернулся на баланс.'}
            </p>
          </Card>
        ) : (
          <ReadingSections
            output={r.output}
            text={live.text}
            streaming={live.streaming}
            bodyLabel="что говорят звёзды"
            showTitle={false}
          />
        )}
        <p className="caps caps-on-art m-0 text-center text-[10.5px]">
          один и тот же вопрос разбираем раз в сутки
        </p>
        {r.status === 'done' && r.output && (
          <Button onClick={() => share.open(r.id, 'horary')}>В сторис</Button>
        )}
        <Button variant="secondary" onClick={() => void navigate('/')}>
          На главную
        </Button>
      </m.div>
      {share.elements}
    </>
  );
}

const STANCE_MARK: Record<TestimonyView['stance'], string> = {
  positive: '＋',
  negative: '−',
  neutral: '·',
};

/** «Почему звёзды так считают»: свёрнуто по умолчанию, справочные (кто есть кто) первыми. */
function Testimonies({ items }: { items: TestimonyView[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <div className="border-t border-line-soft pt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 py-1 text-left font-semibold text-ink"
      >
        Почему звёзды так считают
        <span
          aria-hidden
          className={cx('text-gold transition-transform duration-200', open && 'rotate-180')}
        >
          ⌄
        </span>
      </button>
      {open && (
        <ul id={listId} className="m-0 mt-2 flex list-none flex-col gap-2.5 p-0">
          {items.map((t) => (
            <li
              key={t.id}
              className={cx(
                'grid grid-cols-[24px_1fr] gap-2 text-[13.5px] leading-[1.45]',
                t.reference && 'text-ink-soft',
              )}
            >
              <span
                aria-hidden
                className={cx(
                  'text-center text-[16px] leading-[1.3]',
                  t.stance === 'positive' && 'text-[#5E7A44]',
                  t.stance === 'negative' && 'text-rose-text',
                  t.stance === 'neutral' && 'text-gold-text',
                )}
                style={{ fontFamily: '"Noto Sans Symbols 2","Segoe UI Symbol",sans-serif' }}
              >
                {t.glyph ? `${t.glyph}︎` : STANCE_MARK[t.stance]}
              </span>
              <span>
                <span className="sr-only">
                  {t.stance === 'positive' ? 'За: ' : t.stance === 'negative' ? 'Против: ' : ''}
                </span>
                {t.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
