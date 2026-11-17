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

/** Путь пальца вниз до отрыва, px. После него листок уже не возвращается. */
export const TEAR_DISTANCE = 76;
/** Насколько листок сдвинут вниз в покое: над ним видна шапка сегодняшнего листка. */
const REST_Y = 276;
const REST_X = 12;
const REST_ROT = 2.5;
/** На сколько градусов раскрывается щель у перфорации перед отрывом. */
const WEDGE = 2.4;
/** Лёгких щелчков по пути до отрыва. */
const TICKS = 7;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface LooseLeafProps {
  children: ReactNode;
  /** Листок оторвали (потянули вниз или нажали). Возвращает false, если не получилось: листок вернётся. */
  onTear: () => Promise<boolean>;
  /** Имя для скринридера: «Вчерашний листок», «Обложка календаря». */
  label: string;
}

interface Pose {
  /** Смещение за пальцем: по вертикали всегда, по горизонтали только после отрыва. */
  dx: number;
  dy: number;
  /** Перфорация уже порвалась: листок идёт за пальцем и на место не вернётся. */
  ripped: boolean;
}
const REST: Pose = { dx: 0, dy: 0, ripped: false };

/**
 * Листок, который лежит поверх сегодняшнего: вчерашний утром или обложка в первый день.
 * Тянешь вниз: щель у перфорации раскрывается, на пороге листок рвётся (один раз, назад не
 * приклеится), идёт за пальцем и падает, когда отпустишь. Касание и клавиатура отрывают без жеста.
 */
export function LooseLeaf({ children, onTear, label }: LooseLeafProps) {
  const [pose, setPose] = useState<Pose>(REST);
  const [dragging, setDragging] = useState(false);
  /** Куда улетает оторванный листок; null, пока он на месте или в руке. */
  const [fall, setFall] = useState<{ x: number; rot: number; fade: boolean } | null>(null);
  const grip = useRef<{ x: number; y: number; at: number; moved: number } | null>(null);
  const last = useRef<{ x: number; at: number; vx: number }>({ x: 0, at: 0, vx: 0 });
  const live = useRef<Pose>(REST);
  const tick = useRef(0);
  const busy = useRef(false);

  const put = (next: Pose) => {
    live.current = next;
    setPose(next);
  };

  const tear = async (vx = 0) => {
    if (busy.current) return;
    busy.current = true;
    if (!live.current.ripped) haptic.heavy();
    const side = vx === 0 ? 1 : Math.sign(vx);
    setFall({
      x: REST_X + live.current.dx + clamp(vx * 0.35, -220, 220) + side * 40,
      rot: side * 16 + clamp(vx * 0.02, -8, 8),
      fade: reducedMotion(),
    });
    const ok = await onTear();
    if (!ok) {
      setFall(null);
      put(REST);
      tick.current = 0;
    }
    busy.current = false;
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (fall || busy.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    grip.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, moved: 0 };
    last.current = { x: e.clientX, at: e.timeStamp, vx: 0 };
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = grip.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    g.moved = Math.max(g.moved, Math.hypot(dx, dy));
    const dt = e.timeStamp - last.current.at;
    if (dt > 0) {
      const vx = ((e.clientX - last.current.x) / dt) * 1000;
      last.current = { x: e.clientX, at: e.timeStamp, vx: last.current.vx * 0.5 + vx * 0.5 };
    }
    let ripped = live.current.ripped;
    if (!ripped) {
      const step = Math.floor(clamp(dy / TEAR_DISTANCE, 0, 1) * TICKS);
      if (step > tick.current) haptic.select();
      tick.current = step;
      if (dy >= TEAR_DISTANCE) {
        ripped = true;
        haptic.heavy();
      }
    }
    // До отрыва листок держится за корешок: вверх почти не идёт, вбок не идёт совсем.
    put({ dx: ripped ? dx : 0, dy: dy > 0 || ripped ? dy : dy / 6, ripped });
  };
  const release = (cancelled: boolean) => (e: PointerEvent<HTMLDivElement>) => {
    const g = grip.current;
    if (!g) return;
    grip.current = null;
    setDragging(false);
    if (live.current.ripped) void tear(last.current.vx);
    // Короткое касание без движения тоже отрывает: жест не должен быть единственным способом.
    else if (!cancelled && g.moved < 6 && e.timeStamp - g.at < 450) void tear();
    else {
      put(REST);
      tick.current = 0;
    }
  };

  const give = 1 - Math.pow(1 - clamp(pose.dy / TEAR_DISTANCE, 0, 1), 1.7);
  const x = fall ? fall.x : REST_X + pose.dx;
  const y = fall && !fall.fade ? 1400 : REST_Y + pose.dy;
  const rot = fall
    ? REST_ROT + WEDGE + fall.rot
    : REST_ROT + WEDGE * give + (pose.ripped ? clamp(pose.dx * 0.03, -9, 9) : 0);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${label}. ${S.home.pull_hint}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={release(false)}
      onPointerCancel={release(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void tear();
        }
      }}
      className="absolute top-0 left-0 w-full origin-top-left cursor-grab touch-none select-none active:cursor-grabbing"
      style={{
        height: 'calc(100% + 60px)',
        transform:
          fall && fall.fade
            ? `translate(${REST_X + pose.dx}px, ${y}px) rotate(${REST_ROT}deg)`
            : `translate(${x}px, ${y}px) rotate(${rot}deg)`,
        opacity: fall?.fade ? 0 : 1,
        pointerEvents: fall ? 'none' : undefined,
        transition: dragging
          ? 'none'
          : fall
            ? fall.fade
              ? 'opacity 0.15s linear'
              : 'transform 0.5s cubic-bezier(0.5, 0, 0.9, 0.55)'
            : 'transform 0.22s cubic-bezier(0.2, 0.7, 0.3, 1)',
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
