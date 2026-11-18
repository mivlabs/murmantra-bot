import { NatalChartResponse, type Reading } from '@ezokot/contracts';
import { FOLLOWUP_PARENT_KINDS, getSku } from '@ezokot/core/browser';
import { useQuery } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { api, ApiRequestError } from '../../api/client';
import { useLiveReading } from '../../api/live';
import { useMe } from '../../app/me';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { Inset, Label, Notice, Quote } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { cardInfo } from '../../components/CardArt';
import { LoadingFill } from '../../components/Loading';
import { MatrixChart } from '../../components/MatrixChart';
import { NatalWheel } from '../../components/NatalWheel';
import { Price } from '../../components/marks';
import { PaywallSheet } from '../../components/PaywallSheet';
import { ReadingSections } from '../../components/ReadingSections';
import { NavBottom, Screen } from '../../components/Screen';
import { TarotCard } from '../../components/TarotCard';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { cx } from '../../lib/cx';
import { dateOfInstant } from '../../lib/day';
import { matrixFromInput } from '../../lib/matrixChart';
import {
  cardsFromInput,
  KIND_LABELS,
  positionLabels,
  VERDICT_LABELS,
  verdictOf,
  type DrawnCardView,
  type Verdict,
} from '../../lib/readings';
import { fill, S } from '../../lib/text';
import { HoraryResult } from '../horary/HoraryResult';
import { useHoraryAsk } from '../horary/useHoraryAsk';
import {
  ASK_PATH,
  HISTORY_PATH,
  MATRIX_CALC_PATH,
  NATAL_CALC_PATH,
  parseReadingNavState,
  readingNavState,
} from '../paths';
import { toPortraitError } from '../portrait/flow';
import { useShareReading } from '../share/useShareReading';
import { Followups } from './Followups';

/** Пауза до первого переворота и шаг между картами, с. */
const FIRST_FLIP_S = 0.35;
const FLIP_STEP_S = 0.55;
const HORARY_STARS = getSku('horary1').stars;
const TAROT3_STARS = getSku('tarot3').stars;

/** Что стоит после названия вида в подписи над вопросом. */
const KIND_NOTES: Partial<Record<Reading['kind'], string>> = {
  yesno: 'да или нет',
  tarot3: 'твой вопрос',
  tarot5: 'пять карт',
  horary: 'карта неба на минуту вопроса',
};

/**
 * Оборот листка с ответом. Только что созданный (`state.fresh`): карты переворачиваются по
 * очереди, потом текст проявляется стримом. Из истории карты сразу лицом вверх. Под готовым
 * раскладом уточнения и ступень выше на тот же вопрос. Карты и вердикт считает сервер.
 */
export function ReadingScreen() {
  const { id = '' } = useParams();
  const location = useLocation();
  const nav = parseReadingNavState(location.state);
  const me = useMe();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['reading', id],
    queryFn: ({ signal }) => api.getReading(id, signal),
    enabled: id !== '',
  });
  const live = useLiveReading(q.data?.reading ?? null);
  const r = live.reading;
  // Нормализованный вопрос отдаёт только `GET /readings/:id`: в `done` стрима его нет.
  const question = q.data?.reading.question ?? null;
  // `fresh` из навигации только на первый показ: сбрасываем в history.state, чтобы
  // перезапуск и возврат назад не проигрывали переворот снова.
  const [freshId, setFreshId] = useState<string | null>(nav.fresh ? id : null);
  const fresh = nav.fresh === true || freshId === id;
  // «Этот вопрос сегодня уже звучал»: тоже только на первый показ после повторного вопроса.
  const [repeatId, setRepeatId] = useState<string | null>(nav.repeat ? id : null);
  const repeat = nav.repeat === true || repeatId === id;
  const { pathname, search, hash } = location;
  useEffect(() => {
    if (!nav.fresh && !nav.repeat) return;
    if (nav.fresh) setFreshId(id);
    if (nav.repeat) setRepeatId(id);
    void navigate({ pathname, search, hash }, { replace: true, state: null });
  }, [nav.fresh, nav.repeat, id, navigate, pathname, search, hash]);

  if (q.isPending) {
    return (
      <Screen where="Оборот">
        <LoadingFill label="переворачиваем листок" />
      </Screen>
    );
  }

  if (q.isError || !r) {
    const notFound = q.error instanceof ApiRequestError && q.error.status === 404;
    return (
      <Screen where="Оборот">
        <Notice
          alert
          title={notFound ? 'Такого листка нет' : 'Не открылось'}
          label="что случилось"
          actions={
            <>
              {!notFound && <Button onClick={() => void q.refetch()}>Попробовать ещё раз</Button>}
              <Button variant="secondary" onClick={() => void navigate('/')}>
                {S.reading.back_to_leaf}
              </Button>
            </>
          }
        >
          <p>{q.error?.message ?? S.errors.generic}</p>
        </Notice>
      </Screen>
    );
  }

  const note = KIND_NOTES[r.kind];
  return (
    <Screen
      where={fill(S.reading.reverse_label, { date: dateOfInstant(r.created_at, me.data?.tz) })}
    >
      <header className="mt-4 shrink-0">
        <Label>
          {KIND_LABELS[r.kind]}
          {note ? ` · ${note}` : ''}
        </Label>
        {question && <h1 className="question mt-1.5">«{question}»</h1>}
      </header>
      {repeat && (
        <Inset role="status" className="mt-4">
          <p>{S.limits.same_question}</p>
        </Inset>
      )}
      {r.kind === 'horary' ? (
        <HoraryResult key={r.id} reading={r} live={live} fresh={fresh} tz={me.data?.tz} />
      ) : (
        <ReadingBody key={r.id} reading={r} live={live} fresh={fresh} />
      )}
    </Screen>
  );
}

function ReadingBody({
  reading: r,
  live,
  fresh,
}: {
  reading: Reading;
  live: ReturnType<typeof useLiveReading>;
  fresh: boolean;
}) {
  const navigate = useNavigate();
  const me = useMe();
  const toast = useToast();
  const horary = useHoraryAsk();
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  const share = useShareReading();
  const cards = cardsFromInput(r.input);
  const labels = positionLabels(r.input, cards.length);
  const verdict = r.kind === 'yesno' ? verdictOf(r) : null;
  const [revealed, setRevealed] = useState(!fresh || cards.length === 0);
  const done = r.output !== null;
  const tarotParent = FOLLOWUP_PARENT_KINDS.includes(r.kind);
  /** Кризисное уточнение: на экране больше ничего не продаём (business-processes 2.9). */
  const [crisis, setCrisis] = useState(false);
  const questionId = r.question_id;
  const upsell = !crisis && done && questionId !== null && (tarotParent || r.kind === 'yesno');
  const balances = me.data?.balances;
  const busy = paid.busy || horary.busy;

  /** Ступень выше после одной карты: три карты на тот же вопрос. */
  const spreadThree = async () => {
    if (!questionId) return;
    track('ladder_selected', { tier: 'tarot3' });
    const out = await paid.run(
      { kind: 'tarot3', question_id: questionId },
      { confirm: paywall.confirm },
    );
    if (!out) return;
    if (out.status === 'created') {
      if (out.duplicate) track('dup_question_shown', { kind: 'tarot3' });
      void navigate(`/readings/${out.reading.id}`, {
        state: readingNavState(out.duplicate ? { repeat: true } : { fresh: true }),
      });
    } else if (out.status === 'error') {
      toast.show(toPortraitError(out.error).message, 'error');
    }
  };
  const askStars = () => {
    if (!questionId) return;
    track('ladder_selected', { tier: 'horary' });
    void horary.ask(questionId);
  };

  const chartMatrix = r.kind === 'matrix_full' ? matrixFromInput(r.input) : null;
  const natal = r.kind === 'natal_full' ? NatalChartResponse.safeParse(r.input.chart) : null;
  const natalChart = natal?.success ? natal.data : null;

  const onLast = (i: number) => (i === cards.length - 1 ? () => setRevealed(true) : undefined);
  const delayOf = (i: number) => FIRST_FLIP_S + i * FLIP_STEP_S;

  return (
    <>
      {chartMatrix && (
        <figure className="m-0 mt-[18px] shrink-0 border border-ink bg-field px-3 pt-3 pb-2">
          <figcaption className="flex items-baseline justify-between">
            <span className="label">{S.matrix.chart_label}</span>
            <Link to={MATRIX_CALC_PATH} className="label text-blue no-underline">
              {S.matrix.calc_title}
            </Link>
          </figcaption>
          <MatrixChart
            matrix={chartMatrix}
            animate={fresh}
            className="mx-auto mt-1 max-w-[400px]"
          />
        </figure>
      )}
      {natalChart && (
        <figure className="m-0 mt-[18px] shrink-0 border border-ink bg-field px-3 pt-3 pb-2">
          <figcaption className="flex items-baseline justify-between">
            <span className="label">{S.natal.chart_label}</span>
            <Link to={NATAL_CALC_PATH} className="label text-blue no-underline">
              {S.natal.calc_link}
            </Link>
          </figcaption>
          <NatalWheel chart={natalChart} instant={!fresh} className="mt-2" />
        </figure>
      )}
      {r.kind === 'yesno' && cards[0] ? (
        <YesNoHead
          card={cards[0]}
          verdict={revealed ? verdict : null}
          fresh={fresh}
          onRevealed={() => setRevealed(true)}
        />
      ) : (
        cards.length > 0 && (
          <ol
            aria-label="Карты расклада"
            className="mt-[18px] flex shrink-0 list-none flex-wrap justify-center gap-x-2.5 gap-y-4 p-0"
          >
            {cards.map((c, i) => (
              <li key={`${c.cardId}-${i}`} className="w-[calc((100%-20px)/3)] max-w-[122px]">
                <CardFigure
                  card={c}
                  label={labels[i]}
                  fresh={fresh}
                  delay={delayOf(i)}
                  onRevealed={onLast(i)}
                />
              </li>
            ))}
          </ol>
        )
      )}
      {revealed && (
        <m.div
          className="flex flex-1 flex-col"
          initial={fresh ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        >
          {live.failed ? (
            <Inset label="что случилось" role="alert" className="mt-5">
              <p>{live.error?.message ?? S.errors.reading_failed}</p>
            </Inset>
          ) : (
            <ReadingSections
              output={r.output}
              text={live.text}
              streaming={live.streaming}
              showQuote={false}
            />
          )}
          {done && tarotParent && <Followups parent={r} onCrisis={() => setCrisis(true)} />}
          {upsell && r.kind === 'yesno' && (
            <section className="mt-[22px] flex shrink-0 flex-col gap-2.5">
              <p className="voice">{S.ladder.upgrade_after_yesno}</p>
              <Button
                price={(balances?.tarot3 ?? 0) > 0 ? S.ladder.from_stock : TAROT3_STARS}
                loading={paid.busy}
                disabled={busy}
                onClick={() => void spreadThree()}
              >
                Разложить на три карты
              </Button>
              <StarsButton
                fromStock={(balances?.horary ?? 0) > 0}
                loading={horary.busy}
                disabled={busy}
                onClick={askStars}
              />
              <p className="note text-center">Бесплатный ответ один в сутки. Завтра будет новый.</p>
            </section>
          )}
          {upsell && tarotParent && (
            <Inset label="Ступенью выше" className="mt-[22px]">
              <p>{S.ladder.upgrade_after_tarot}</p>
              <StarsButton
                fromStock={(balances?.horary ?? 0) > 0}
                loading={horary.busy}
                disabled={busy}
                onClick={askStars}
              />
            </Inset>
          )}
          {done && r.output?.quote && <Quote className="mt-[22px]">«{r.output.quote}»</Quote>}
          <NavBottom
            items={[
              // Карточки для сторис у натальной карты пока нет: сервер ответил бы 409.
              ...(done && r.kind !== 'natal_full'
                ? [{ label: S.reading.share, onClick: () => share.open(r.id, r.kind) }]
                : []),
              ...(r.kind === 'yesno' ? [] : [{ label: S.reading.new_question, to: ASK_PATH }]),
              { label: S.reading.to_history, to: HISTORY_PATH },
            ]}
          />
        </m.div>
      )}
      {horary.elements}
      {share.elements}
      <PaywallSheet {...paywall.sheet} title={S.ladder.three_title} note={S.ladder.three_text} />
    </>
  );
}

/** Карта расклада с подписью позиции сверху, названием и положением снизу. */
function CardFigure({
  card,
  label,
  fresh,
  delay,
  onRevealed,
}: {
  card: DrawnCardView;
  label?: string;
  fresh: boolean;
  delay: number;
  onRevealed?: () => void;
}) {
  const info = cardInfo(card.cardId);
  return (
    <figure className="m-0 flex flex-col items-center text-center">
      {label && <Label className="mb-1.5 text-[10.5px]">{label}</Label>}
      <TarotCard
        card={card}
        flipped
        instant={!fresh}
        delay={delay}
        onRevealed={onRevealed}
        className="w-full"
      />
      <figcaption className="mt-1.5">
        <div className="font-serif text-[16px] leading-5">{info.name}</div>
        <div className="font-serif text-[13px] leading-[17px] text-grey italic">
          {card.reversed ? S.reading.reversed : S.reading.upright}
        </div>
      </figcaption>
    </figure>
  );
}

const VERDICT_SIZE: Record<Verdict, string> = {
  yes: 'text-[112px] leading-[100px]',
  no: 'text-[84px] leading-[84px]',
  maybe: 'text-[44px] leading-[46px]',
};

/** Одна карта: карта слева, крупный ответ справа, под ним номер, название и положение. */
function YesNoHead({
  card,
  verdict,
  fresh,
  onRevealed,
}: {
  card: DrawnCardView;
  /** null: карта ещё не перевернулась, ответ не показываем. */
  verdict: Verdict | null;
  fresh: boolean;
  onRevealed: () => void;
}) {
  const info = cardInfo(card.cardId);
  return (
    <section className="mt-[18px] flex shrink-0 items-center gap-4">
      <TarotCard
        card={card}
        flipped
        instant={!fresh}
        delay={FIRST_FLIP_S}
        onRevealed={onRevealed}
        className="w-[44%] max-w-[160px] shrink-0"
      />
      <div className="min-w-0 flex-1" aria-live="polite">
        {verdict && (
          <>
            <div className={cx('font-serif font-bold', VERDICT_SIZE[verdict])}>
              <span className="sr-only">Ответ: </span>
              {VERDICT_LABELS[verdict]}
            </div>
            <Label className="mt-3">Карта{info.roman ? ` · ${info.roman}` : ''}</Label>
            <div className="font-serif text-[26px] leading-[31px]">{info.name}</div>
            <div className="font-serif text-[15px] leading-5 text-grey italic">
              {card.reversed ? S.reading.reversed : S.reading.upright}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** «Спросить звёзды» контурной кнопкой: цена или «из запаса» после точки. */
function StarsButton({
  fromStock,
  loading,
  disabled,
  onClick,
}: {
  fromStock: boolean;
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button variant="secondary" loading={loading} disabled={disabled} onClick={onClick}>
      <span className="inline-flex items-baseline gap-2">
        Спросить звёзды
        <span aria-hidden>·</span>
        {fromStock ? S.ladder.from_stock : <Price stars={HORARY_STARS} size={13} />}
      </span>
    </Button>
  );
}
