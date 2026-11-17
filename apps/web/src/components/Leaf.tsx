import type { Almanac, LeafQuestion, Reading } from '@ezokot/contracts';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';
import { cardsFromInput } from '../lib/readings';
import { fill, S } from '../lib/text';
import { Label, PriceRow, RowValue } from './Blocks';
import { CardArt, cardInfo } from './CardArt';
import { Arrow, MoonIcon, SunIcon, type StampName } from './marks';

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Пилюля в шапке листка: «3 в запасе». Зона нажатия 44, сама пилюля 28. */
export function Pill({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        onClick?.();
      }}
      className="-my-2 inline-flex h-11 cursor-pointer items-center border-0 bg-transparent p-0 text-ink"
    >
      <span className="inline-flex h-7 items-center rounded-[14px] border border-ink px-3 text-[11px] leading-[14px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase">
        {children}
      </span>
    </button>
  );
}

/** Строка над линейкой: приветствие курсивом и то, что справа (пилюля запаса, номер листа). */
export function Greet({ text, right }: { text: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex h-8 shrink-0 items-center justify-between gap-3">
      <div className="min-w-0 truncate font-serif text-[18px] leading-6 italic">{text}</div>
      {right}
    </header>
  );
}

export interface LeafFaceProps {
  almanac: Almanac;
  /** Карта дня этого листка; null: листок ещё не оторван, под числом рубашка. */
  daily: Reading | null;
  /** Заголовок карты: h1 на сегодняшнем листке, h2 на вчерашнем. */
  titleAs?: 'h1' | 'h2';
  /** Куда ведёт тап по карте и числу (оборот листка). Без него блок не ссылка. */
  to?: string;
}

/**
 * Лицо листка: месяц и день недели, карта дня рядом с большим числом, небо и примета.
 * Красный день календаря (воскресенье, новолуние, полнолуние) печатается киноварью.
 */
export function LeafFace({ almanac: a, daily, titleAs: Title = 'h1', to }: LeafFaceProps) {
  const card = cardsFromInput(daily?.input)[0] ?? null;
  const info = card ? cardInfo(card.cardId) : null;
  const phrase = daily?.output?.quote || daily?.output?.paragraphs[0] || '';
  return (
    <>
      <div
        className={cx(
          'flex h-[34px] shrink-0 items-center justify-between font-serif text-[15px] leading-5 tracking-[0.34em] uppercase',
          a.red && 'text-red-text',
        )}
      >
        <span>{a.month_ru}</span>
        <span className="-mr-[0.34em]">{a.weekday_ru}</span>
      </div>
      <div aria-hidden className={cx('h-px shrink-0', a.red ? 'bg-red' : 'bg-ink')} />

      <section className="relative mt-3 flex min-h-[236px] shrink-0 items-start">
        {to && card && (
          <Link to={to} aria-label="Открыть карту дня" className="absolute inset-0 z-[1]" />
        )}
        <CardArt
          cardId={card?.cardId ?? 'back'}
          reversed={card?.reversed}
          alt={card ? undefined : ''}
          className="-mt-[5px] -ml-2 w-[160px] shrink-0"
        />
        <div className="ml-3 flex min-w-0 flex-1 flex-col">
          <div
            className={cx(
              'mt-3.5 -ml-3 h-24 font-serif text-[128px] leading-[96px] font-bold tracking-[-0.02em]',
              a.red && 'text-red',
            )}
          >
            <span className="sr-only">
              {a.weekday_ru}, {a.day}
            </span>
            <span aria-hidden>{a.day}</span>
          </div>
          {card && info ? (
            <>
              <Label className="mt-2">
                {info.roman ? fill(S.home.card_label, { roman: info.roman }) : 'Карта дня'}
                {card.reversed ? ` · ${S.reading.reversed}` : ''}
              </Label>
              <Title className="mt-0.5 font-serif text-[31px] leading-[34px]">{info.name}</Title>
              {phrase && <p className="voice mt-1 line-clamp-3">{phrase}</p>}
            </>
          ) : (
            <>
              <Label className="mt-2">Карта дня</Label>
              <p className="voice mt-1 text-grey">{S.onboarding.first_caption}</p>
            </>
          )}
        </div>
      </section>

      {a.event ? (
        <section className="mt-3 shrink-0 border-y border-ink py-[9px]">
          <div className="flex items-center gap-2 text-[11.5px] leading-4">
            <MoonIcon elongation={a.moon.elongation} />
            <span className="font-semibold">{a.event.title_ru}</span>
            <span className="text-grey">{a.sun.text_ru}</span>
          </div>
          <p className="voice mt-1.5">{a.event.text_ru}</p>
        </section>
      ) : (
        <section className="mt-3 grid shrink-0 grid-cols-2 gap-3 border-y border-ink py-[9px] text-[11.5px] leading-4">
          <SkyCell
            icon={<MoonIcon elongation={a.moon.elongation} />}
            title={a.moon.label_ru}
            sub={a.moon.detail_ru}
          />
          <SkyCell icon={<SunIcon />} title={a.sun.text_ru} sub={a.moon.next.text_ru} />
        </section>
      )}

      <p className="mt-[9px] flex shrink-0 items-baseline gap-2.5">
        <span className="label whitespace-nowrap">{S.home.omen_label}</span>
        <span className="voice">{a.omen}</span>
      </p>
    </>
  );
}

function SkyCell({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="mt-px">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{cap(title)}</span>
        <span className="block truncate text-grey">{sub}</span>
      </span>
    </div>
  );
}

/** Подсказка «Тяни, оторвётся» со стрелкой вниз. */
export function PullHint() {
  return (
    <span className="nav-text inline-flex items-center gap-[7px] whitespace-nowrap">
      {S.home.pull_hint}
      <Arrow dir="down" size={14} />
    </span>
  );
}

/** Сколько надо протянуть листок вниз, чтобы он оторвался, px. */
export const TEAR_DISTANCE = 96;
/** Насколько листок сдвинут вниз в покое: над ним видна шапка сегодняшнего листка. */
const REST_Y = 276;

export interface LooseLeafProps {
  children: ReactNode;
  /** Листок оторвали (потянули вниз или нажали). Возвращает false, если не получилось: листок вернётся. */
  onTear: () => Promise<boolean>;
  /** Имя для скринридера: «Вчерашний листок», «Обложка календаря». */
  label: string;
}

/**
 * Листок, который лежит поверх сегодняшнего: вчерашний утром или обложка в первый день.
 * Отрывается жестом вниз; для клавиатуры и скринридера он же кнопка.
 */
export function LooseLeaf({ children, onTear, label }: LooseLeafProps) {
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [gone, setGone] = useState(false);
  const start = useRef<number | null>(null);
  const busy = useRef(false);

  const tear = async () => {
    if (busy.current) return;
    busy.current = true;
    haptic.heavy();
    setGone(true);
    const ok = await onTear();
    if (!ok) {
      setGone(false);
      setPull(0);
    }
    busy.current = false;
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (gone) return;
    start.current = e.clientY;
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (start.current === null) return;
    const dy = e.clientY - start.current;
    // Вверх листок почти не идёт: он держится за корешок.
    setPull(dy > 0 ? dy : dy / 6);
  };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    setDragging(false);
    if (pull >= TEAR_DISTANCE) void tear();
    // Короткий тап без движения: тоже отрываем, жест не должен быть единственным способом.
    else if (Math.abs(pull) < 6) void tear();
    else setPull(0);
  };

  const y = gone ? 1400 : REST_Y + pull;
  const rot = gone ? 16 : 2.5 + Math.max(0, pull) * 0.02;
  const x = gone ? 60 : 12;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${label}. ${S.home.pull_hint}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        start.current = null;
        setDragging(false);
        setPull(0);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void tear();
        }
      }}
      className="absolute top-0 left-0 w-full origin-top-left cursor-grab touch-none select-none active:cursor-grabbing"
      style={{
        height: 'calc(100% + 60px)',
        transform: `translate(${x}px, ${y}px) rotate(${rot}deg)`,
        transition: dragging
          ? 'none'
          : gone
            ? 'transform 0.55s cubic-bezier(0.5, 0, 0.9, 0.6)'
            : 'transform 0.4s cubic-bezier(0.3, 1.3, 0.5, 1)',
        filter:
          'drop-shadow(0 -1px 2px rgb(23 19 15 / 0.16)) drop-shadow(0 -8px 24px rgb(23 19 15 / 0.24))',
      }}
    >
      <div aria-hidden className="torn-edge" />
      <div className="leaf flex h-[calc(100%-6px)] flex-col px-5 pt-2">{children}</div>
    </div>
  );
}

const QUESTION_STAMP: Partial<Record<LeafQuestion['kind'], StampName>> = {
  yesno: 'yesno',
  tarot3: 'cards',
  tarot5: 'cards',
  horary: 'stars',
};

/** Строка «Вопросы дня»: штамп способа, вопрос в кавычках, короткий итог курсивом. */
export function QuestionRow({ q, onClick }: { q: LeafQuestion; onClick?: () => void }) {
  return (
    <PriceRow
      stamp={QUESTION_STAMP[q.kind] ?? 'cards'}
      title={q.question ? `«${q.question}»` : 'Вопрос про себя'}
      value={<RowValue>{q.answer}</RowValue>}
      onClick={onClick}
    />
  );
}
