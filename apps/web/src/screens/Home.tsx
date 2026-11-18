import { QUESTION_MAX, QUESTION_MIN, type Leaf } from '@ezokot/contracts';
import { buildPortrait, calcMatrix, getSku, stockTotal } from '@ezokot/core/browser';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ONBOARDING_PATH, PORTRAIT_PATH } from '../app/Gate';
import { useLeaf, useTearLeaf } from '../app/leaf';
import { useMe } from '../app/me';
import { needsOnboarding, useSession, type SessionMe } from '../app/session';
import { AskField } from '../components/AskField';
import { ListSection, Notice, PriceRow, RowValue } from '../components/Blocks';
import { Button } from '../components/Button';
import { CardArt } from '../components/CardArt';
import { Greet, LeafFace, LooseLeaf, Pill, PullHint, QuestionRow } from '../components/Leaf';
import { LoadingFill } from '../components/Loading';
import { Price, Stamp, Tag } from '../components/marks';
import { PaywallSheet } from '../components/PaywallSheet';
import { NavBottom, Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { COMPAT_PATH, INVITE_PATH } from '../lib/compat';
import { greeting, zonedParts } from '../lib/day';
import { fill, plural, S } from '../lib/text';
import { setAskDraft } from './ask/draft';
import { useFullMatrix } from './matrix/useFullMatrix';
import {
  ASK_PATH,
  DAILY_PATH,
  HISTORY_PATH,
  MATRIX_CALC_PATH,
  NATAL_CALC_PATH,
  SETTINGS_PATH,
} from './paths';
import { StockSheet } from './StockSheet';

// Цены для показа из каталога. Списывает и считает сервер.
const COMPAT_STARS = getSku('compat_full').stars;
const MATRIX_STARS = getSku('matrix_full').stars;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Сколько длится падение оторванного листка, мс. */
const FALL_MS = 520;

const DAYS = ['день', 'дня', 'дней'] as const;
const LEAVES = ['листок', 'листка', 'листков'] as const;

/**
 * Главная: листок отрывного календаря. Утром сверху лежит вчерашний листок (в первый день
 * обложка): его отрывают, и под ним сегодняшний с картой дня, небом и приметой. Ниже поле
 * вопроса, вопросы дня и прейскурант. Листок, карту и серию считает сервер.
 */
export function Home() {
  const session = useSession();
  const me = useMe();
  const toast = useToast();
  const profile = me.data ?? session.data;
  const leaf = useLeaf(profile?.tz);
  const tear = useTearLeaf();
  const [falling, setFalling] = useState(false);

  if (leaf.isPending) {
    return (
      <Screen top="none">
        <LoadingFill label="листаем календарь" />
      </Screen>
    );
  }
  if (leaf.isError) {
    return (
      <Screen top="none">
        <Notice
          alert
          title="Листок не открылся"
          label="что случилось"
          actions={
            <Button loading={leaf.isFetching} onClick={() => void leaf.refetch()}>
              Попробовать ещё раз
            </Button>
          }
        >
          <p>{leaf.error.message}</p>
        </Notice>
      </Screen>
    );
  }

  const { today, yesterday, streak } = leaf.data;
  const now = zonedParts(new Date(), profile?.tz);
  const onboarded = session.data ? !needsOnboarding(session.data) : false;
  const hello = greeting(
    now.hour,
    onboarded ? (profile?.display_name ?? profile?.first_name) : null,
  );

  const onTear = async (): Promise<boolean> => {
    setFalling(true);
    try {
      await Promise.all([tear.mutateAsync(), sleep(FALL_MS)]);
      return true;
    } catch (err) {
      toast.show(err instanceof Error ? err.message : S.errors.generic, 'error');
      return false;
    } finally {
      setFalling(false);
    }
  };

  if (!today.daily || falling) {
    return (
      <TearStage
        hello={hello}
        today={today}
        yesterday={yesterday}
        onTear={onTear}
        leafNo={`Лист ${today.almanac.day_of_year} из ${today.almanac.days_in_year}`}
      />
    );
  }
  return (
    <TodayLeaf
      hello={hello}
      today={today}
      streak={streak}
      onboarded={onboarded}
      session={session.data}
    />
  );
}

/** Утро: поверх сегодняшнего листка лежит вчерашний (или обложка), его отрывают. */
function TearStage({
  hello,
  today,
  yesterday,
  onTear,
  leafNo,
}: {
  hello: string;
  today: Leaf;
  yesterday: Leaf | null;
  onTear: () => Promise<boolean>;
  leafNo: string;
}) {
  return (
    <div className="leaf relative isolate h-dvh w-full overflow-hidden text-ink">
      <div className="relative mx-auto h-full max-w-[480px]">
        <div
          className="absolute inset-0 flex flex-col px-5"
          style={{ paddingTop: 'calc(var(--safe-top) + var(--content-top))' }}
        >
          <div aria-hidden className="perforation -mx-5" />
          <Greet text={hello} right={<span className="label">{leafNo}</span>} />
          <div aria-hidden className="rule2 mt-2" />
          <LeafFace almanac={today.almanac} daily={today.daily} />
        </div>
        <LooseLeaf onTear={onTear} label={yesterday ? S.home.yesterday_leaf : 'Обложка календаря'}>
          {yesterday ? (
            <>
              <Greet text={S.home.yesterday_leaf} right={<PullHint />} />
              <div aria-hidden className="rule2 mt-2" />
              <LeafFace almanac={yesterday.almanac} daily={yesterday.daily} titleAs="h2" />
              {yesterday.questions.length > 0 && (
                <ListSection title={S.home.questions_of_day} className="mt-4">
                  {yesterday.questions.slice(0, 3).map((q) => (
                    <QuestionRow key={q.reading_id} q={q} />
                  ))}
                </ListSection>
              )}
            </>
          ) : (
            <Cover year={today.almanac.year} />
          )}
        </LooseLeaf>
      </div>
    </div>
  );
}

/** Обложка календаря: лежит поверх первого листка. */
function Cover({ year }: { year: number }) {
  return (
    <>
      <Greet text="Обложка" right={<PullHint />} />
      <div aria-hidden className="rule2 mt-2" />
      <h1 className="mt-4 -mr-[0.3em] shrink-0 text-center font-serif text-[33px] leading-10 tracking-[0.3em] uppercase">
        Мурмантра
      </h1>
      <div aria-hidden className="rule2 mt-2.5" />
      <div className="flex h-8 shrink-0 items-center justify-between font-serif text-[13px] leading-[18px] tracking-[0.3em] uppercase">
        <span>Отрывной календарь</span>
        <span className="-mr-[0.3em]">{year}</span>
      </div>
      <div aria-hidden className="h-px shrink-0 bg-ink" />
      <div aria-hidden className="relative -mx-5 mt-3.5 h-[262px] shrink-0">
        <CardArt
          cardId="major-18-moon"
          alt=""
          className="absolute top-[30px] left-[calc(50%-157px)] w-[150px] -rotate-[9deg] drop-shadow-[0_6px_10px_rgb(23_19_15/0.2)]"
        />
        <CardArt
          cardId="major-19-sun"
          alt=""
          className="absolute top-[30px] left-[calc(50%+7px)] w-[150px] rotate-[9deg] drop-shadow-[0_6px_10px_rgb(23_19_15/0.2)]"
        />
        <CardArt
          cardId="major-17-star"
          alt=""
          className="absolute top-0.5 left-[calc(50%-85px)] w-[170px] drop-shadow-[0_8px_14px_rgb(23_19_15/0.26)]"
        />
      </div>
      <p className="mt-3 shrink-0 text-center font-serif text-[18px] leading-6 italic">
        {S.onboarding.first_caption}
      </p>
    </>
  );
}

/** Аркан портрета для строки «Мой портрет». Считает `core`, не тот формат даты → null. */
function portraitArcana(birthDate: string | null | undefined): string | null {
  const m = birthDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate) : null;
  if (!m) return null;
  try {
    const matrix = calcMatrix({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) });
    return buildPortrait(matrix).energies[0]?.arcana.name_ru ?? null;
  } catch {
    return null;
  }
}

function TodayLeaf({
  hello,
  today,
  streak,
  onboarded,
  session,
}: {
  hello: string;
  today: Leaf;
  streak: number;
  onboarded: boolean;
  session: SessionMe | undefined;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const fullMatrix = useFullMatrix();
  const [question, setQuestion] = useState('');
  const [stockOpen, setStockOpen] = useState(false);
  const a = today.almanac;
  const balances = me.data?.balances;
  const stock = stockTotal(balances);
  const yesnoFree = me.data?.limits?.yesno_free;
  const arcana = portraitArcana(me.data?.birth_date ?? session?.birth_date);
  const leafNo = `Лист ${a.day_of_year} из ${a.days_in_year}`;

  const ask = () => {
    const q = question.trim();
    if (q.length > 0 && q.length < QUESTION_MIN) {
      toast.show('Напиши вопрос чуть подробнее.', 'error');
      return;
    }
    if (q) setAskDraft(q);
    void navigate(ASK_PATH);
  };

  if (!onboarded) {
    return (
      <Screen top="perforation" className="pb-1.5">
        <Greet text={hello} right={<span className="label">{leafNo}</span>} />
        <div aria-hidden className="rule2 mt-2" />
        <LeafFace almanac={a} daily={today.daily} to={undefined} />
        <section className="mt-[18px] shrink-0 border border-ink bg-field px-4 pt-[13px] pb-[15px]">
          <div className="label">Это твой первый листок</div>
          <p className="mt-[5px] font-serif text-[20px] leading-[26px] italic">
            Подпиши календарь, и он станет твоим: по дате рождения посчитаем аркан твоего портрета.
          </p>
          {session?.gift_from && (
            <p className="voice mt-2">
              {fill(S.onboarding.gift_from_friend, { name: session.gift_from })}
            </p>
          )}
        </section>
        <div className="mt-auto shrink-0 pt-5">
          <Button onClick={() => void navigate(ONBOARDING_PATH)}>Подписать календарь</Button>
          <div className="label mt-3 text-center">Бесплатно · займёт минуту</div>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => void navigate(MATRIX_CALC_PATH)}
          >
            {S.matrix.calc_title}
          </Button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen
      top="perforation"
      footer={
        <NavBottom
          items={[
            { label: S.home.footer_history, to: HISTORY_PATH },
            { label: S.home.footer_gift, to: INVITE_PATH },
            { label: S.home.footer_settings, to: SETTINGS_PATH },
          ]}
        />
      }
    >
      <Greet
        text={hello}
        right={
          <Pill
            onClick={() => {
              track('stock_opened', {});
              setStockOpen(true);
            }}
          >
            {stock > 0 ? fill(S.home.stock_pill, { n: stock }) : S.home.stock_pill_empty}
          </Pill>
        }
      />
      <div aria-hidden className="rule2 mt-2" />
      <LeafFace almanac={a} daily={today.daily} to={DAILY_PATH} />

      {session?.welcome_gift && stock > 0 && (
        <section className="mt-3.5 flex shrink-0 items-start gap-3 border border-ink bg-field px-3.5 pt-[11px] pb-3">
          <Stamp name="cards" size={30} />
          <div>
            <div className="text-[10.5px] leading-[14px] font-semibold tracking-[0.1em] text-blue uppercase">
              [ к первому листку ]
            </div>
            <p className="mt-[3px] font-serif text-[17px] leading-[22px] italic">
              {S.onboarding.gift_text}
            </p>
            {session.gift_from && (
              <p className="mt-1 font-serif text-[17px] leading-[22px] italic">
                {fill(S.onboarding.gift_from_friend, { name: session.gift_from })}
              </p>
            )}
          </div>
        </section>
      )}

      <section className="mt-3.5 shrink-0">
        <AskField
          value={question}
          onChange={setQuestion}
          onSubmit={ask}
          maxLength={QUESTION_MAX}
          placeholder={S.home.ask_placeholder}
          label={S.ladder.your_question}
        />
      </section>

      {today.questions.length > 0 && (
        <ListSection title={S.home.questions_of_day} className="mt-4">
          {today.questions.map((q) => (
            <QuestionRow
              key={q.reading_id}
              q={q}
              onClick={() => void navigate(`/readings/${q.reading_id}`)}
            />
          ))}
        </ListSection>
      )}

      <ListSection title={S.home.pricelist_label} className="mt-4">
        <PriceRow
          stamp="yesno"
          title={S.home.pricelist_yesno}
          value={
            yesnoFree === undefined ? undefined : yesnoFree ? (
              <Tag>{S.home.pricelist_yesno_free}</Tag>
            ) : (
              <RowValue>{S.home.pricelist_yesno_used}</RowValue>
            )
          }
          onClick={() => {
            if (yesnoFree === false) toast.show(S.limits.yesno_used);
            void navigate(ASK_PATH);
          }}
        />
        <PriceRow
          stamp="pair"
          title={S.home.pricelist_compat}
          value={<Price stars={COMPAT_STARS} />}
          onClick={() => void navigate(COMPAT_PATH)}
        />
        <PriceRow
          stamp="matrix"
          title={S.home.pricelist_matrix_calc}
          value={<Tag>{S.matrix.calc_free}</Tag>}
          onClick={() => void navigate(MATRIX_CALC_PATH)}
        />
        <PriceRow
          stamp="stars"
          title={S.home.pricelist_natal}
          value={<Tag>{S.natal.free}</Tag>}
          onClick={() => void navigate(NATAL_CALC_PATH)}
        />
        <PriceRow
          stamp="matrix"
          title={S.home.pricelist_matrix}
          value={
            (balances?.matrix_full ?? 0) > 0 ? (
              <Tag tone="blue">в запасе</Tag>
            ) : (
              <Price stars={MATRIX_STARS} />
            )
          }
          busy={fullMatrix.busy}
          onClick={() => void fullMatrix.start()}
        />
        <PriceRow
          stamp="portrait"
          title={S.home.pricelist_portrait}
          value={arcana ? <RowValue>{arcana}</RowValue> : undefined}
          onClick={() => void navigate(PORTRAIT_PATH)}
        />
      </ListSection>

      <div className="mt-auto shrink-0 pt-4 pb-2.5 text-center text-[10.5px] leading-[14px] tracking-[0.08em] text-grey">
        <p>
          {leafNo} · до Нового года {a.days_to_new_year} {plural(a.days_to_new_year, DAYS)}
        </p>
        {streak >= 2 && (
          <p className="mt-[3px] font-semibold text-ink">
            {streak} {plural(streak, LEAVES)} подряд
          </p>
        )}
        {import.meta.env.DEV && (
          <Link to="/dev/kit" className="mt-1 inline-block underline">
            дизайн-система
          </Link>
        )}
      </div>

      <StockSheet open={stockOpen} onClose={() => setStockOpen(false)} />
      <PaywallSheet {...fullMatrix.sheet} note={S.matrix.full_text} />
    </Screen>
  );
}
