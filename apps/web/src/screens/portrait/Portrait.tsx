import { getSku, type Portrait as PortraitData } from '@ezokot/core/browser';
import { useQueryClient } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ONBOARDING_PATH, type PortraitLocationState } from '../../app/Gate';
import { useMe } from '../../app/me';
import { SESSION_KEY, useSession } from '../../app/session';
import { haptic } from '../../app/telegram';
import { Inset, Label, ListSection, Notice, PriceRow, Quote } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { CardArt } from '../../components/CardArt';
import { Price, Tag } from '../../components/marks';
import { MatrixCounting } from '../../components/MatrixCounting';
import { PaywallSheet } from '../../components/PaywallSheet';
import { Screen } from '../../components/Screen';
import { StreamText } from '../../components/StreamText';
import { track } from '../../lib/analytics';
import {
  matrixArt,
  portraitFromInput,
  sectionsFromOutput,
  splitStream,
  type StreamSections,
} from '../../lib/portrait';
import { toRoman } from '../../lib/roman';
import { S } from '../../lib/text';
import { useFullMatrix } from '../matrix/useFullMatrix';
import { MATRIX_CALC_PATH } from '../paths';
import { useShareReading } from '../share/useShareReading';
import type { PortraitError } from './flow';
import { usePortrait } from './usePortrait';

/** Цена для показа (architecture.md: web берёт её из core/catalog). Сумму считает сервер. */
const FULL_MATRIX_STARS = getSku('matrix_full').stars;

/** «2001-03-14» → «14.03.2001». */
const birthLabel = (iso: string | null | undefined) => {
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return p ? `${p[3]}.${p[2]}.${p[1]}` : '';
};

/**
 * Бесплатный портрет по дате рождения (docs/business-processes.md 2.2): три аркана сразу, как
 * только сервер прислал матрицу, затем текст стримом, совет и цитата. Готовый портрет
 * открывается без новой генерации. Арканы считает сервер, экран их только показывает.
 */
export function Portrait() {
  const location = useLocation();
  const navigate = useNavigate();
  // `fresh` только на первый показ: запоминаем и сразу сбрасываем в history.state, иначе
  // перезапуск или возврат назад снова пошли бы по ветке «портрета ещё нет».
  const [fresh] = useState(() => (location.state as PortraitLocationState | null)?.fresh === true);
  const stateFresh = (location.state as PortraitLocationState | null)?.fresh === true;
  const { pathname } = location;
  useEffect(() => {
    if (stateFresh) void navigate(pathname, { replace: true, state: null });
  }, [stateFresh, pathname, navigate]);
  const p = usePortrait(fresh);
  const session = useSession();
  const me = useMe();
  const qc = useQueryClient();
  const share = useShareReading();
  const fullMatrix = useFullMatrix();

  const portrait = portraitFromInput(p.input);
  const sections: StreamSections | null = p.reading?.output
    ? sectionsFromOutput(p.reading.output)
    : p.text
      ? splitStream(p.text)
      : null;
  const name = session.data?.display_name?.trim();
  const birth = birthLabel(me.data?.birth_date ?? session.data?.birth_date);
  const readingId = p.phase === 'done' ? (p.reading?.id ?? null) : null;

  useEffect(() => {
    if (!readingId) return;
    haptic.heavy();
    track('free_result_viewed', { kind: 'matrix_portrait' }, `free_result_viewed:${readingId}`);
  }, [readingId]);

  const notOnboarded = p.error?.kind === 'not_onboarded';
  useEffect(() => {
    if (notOnboarded) void qc.invalidateQueries({ queryKey: SESSION_KEY });
  }, [notOnboarded, qc]);
  if (notOnboarded) return <Navigate to={ONBOARDING_PATH} replace />;

  const where = birth ? `Портрет · ${birth}` : 'Портрет';
  const streaming = p.phase === 'streaming';
  // Пока нет первых слов, идёт анимация расчёта; арканы и текст открываются вместе с ними.
  const counting = p.phase === 'resolving' || p.phase === 'waiting';
  const fullInStock = (me.data?.balances?.matrix_full ?? 0) > 0;

  if (p.phase === 'error' && p.error) {
    return (
      <Screen where={where}>
        <ErrorBlock error={p.error} onRetry={p.retry} onHome={() => void navigate('/')} />
      </Screen>
    );
  }

  return (
    <Screen where={where}>
      <header className="mt-4 shrink-0">
        <Label>Портрет по дате рождения · три аркана</Label>
        <h1 className="title mt-1">{name ? `${name}, вот твой портрет` : 'Вот твой портрет'}</h1>
      </header>
      {counting && <MatrixCounting className="mt-[10vh]" />}
      {portrait && !counting && <Energies portrait={portrait} animate={fresh} />}
      {portrait && !counting && (
        <section className="mt-[18px] shrink-0 border-t border-ink pt-3.5" aria-busy={streaming}>
          <Label>{S.reading.label_interpretation}</Label>
          {sections?.title && <h2 className="heading mt-1.5">{sections.title}</h2>}
          <StreamText
            className="mt-3"
            text={sections?.body ?? ''}
            streaming={streaming && sections?.section === 'body'}
          />
        </section>
      )}
      {!counting && sections?.advice && (
        <Inset label={S.reading.label_advice} tone="voice" className="mt-5">
          <p className={streaming && sections.section === 'advice' ? 'typing-caret' : undefined}>
            {sections.advice}
          </p>
        </Inset>
      )}
      {p.phase === 'done' && sections?.quote && (
        <Quote className="mt-[22px]">«{sections.quote}»</Quote>
      )}
      {p.phase === 'done' && (
        <>
          <section className="mt-[22px] flex shrink-0 flex-col gap-2.5">
            <Button onClick={() => void navigate('/')}>{S.reading.back_to_leaf}</Button>
            <Button
              variant="secondary"
              onClick={() => readingId && share.open(readingId, 'matrix_portrait')}
            >
              Поделиться портретом
            </Button>
          </section>
          <ListSection title="Дальше по матрице" className="mt-6 pb-2">
            <PriceRow
              stamp="matrix"
              title={S.matrix.calc_row}
              value={<Tag>{S.matrix.calc_free}</Tag>}
              onClick={() => void navigate(MATRIX_CALC_PATH)}
            />
            <PriceRow
              stamp="matrix"
              title={S.matrix.full_title}
              value={
                fullInStock ? <Tag>{S.ladder.from_stock}</Tag> : <Price stars={FULL_MATRIX_STARS} />
              }
              busy={fullMatrix.busy}
              onClick={() => void fullMatrix.start()}
            />
            <p className="note">{S.matrix.full_text}</p>
          </ListSection>
        </>
      )}
      <PaywallSheet {...fullMatrix.sheet} note={S.matrix.full_text} />
      {share.elements}
    </Screen>
  );
}

/** Три аркана портрета: роль сверху, гравюра, название и номер со словом-ключом. */
function Energies({ portrait, animate }: { portrait: PortraitData; animate: boolean }) {
  return (
    <ol className="mt-[18px] grid shrink-0 list-none grid-cols-3 gap-x-2.5 p-0">
      {portrait.energies.map((e, i) => (
        <m.li
          key={e.role}
          className="flex flex-col items-center text-center"
          initial={animate ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 + i * 0.14, duration: 0.4 }}
        >
          <Label className="mb-1.5 text-[10.5px]">{e.title}</Label>
          <CardArt
            cardId={e.arcana.card_id}
            src={matrixArt(e.arcana.number)}
            alt={`Аркан ${e.arcana.number}, ${e.arcana.name_ru}`}
            className="w-full max-w-[122px]"
          />
          <div className="mt-1.5 font-serif text-[16px] leading-5">{e.arcana.name_ru}</div>
          <div className="font-serif text-[13px] leading-[17px] text-grey italic">
            {toRoman(e.arcana.number)}
            {e.arcana.keywords_plus[0] ? ` · ${e.arcana.keywords_plus[0]}` : ''}
          </div>
        </m.li>
      ))}
    </ol>
  );
}

const ERROR_TITLES: Record<PortraitError['kind'], string> = {
  network: 'Нет связи',
  safety: 'Тут остановимся',
  not_onboarded: 'Нужна дата рождения',
  server: 'Не получилось',
};

function ErrorBlock({
  error,
  onRetry,
  onHome,
}: {
  error: PortraitError;
  onRetry: () => void;
  onHome: () => void;
}) {
  const refusal = error.kind === 'safety' ? error.refusal : undefined;
  return (
    <Notice
      alert
      title={ERROR_TITLES[error.kind]}
      label={error.kind === 'network' ? 'проверь интернет' : 'что случилось'}
      actions={
        error.kind === 'safety' ? (
          <Button onClick={onHome}>{S.reading.back_to_leaf}</Button>
        ) : (
          <>
            <Button onClick={onRetry}>Попробовать ещё раз</Button>
            <Button variant="secondary" onClick={onHome}>
              {S.reading.back_to_leaf}
            </Button>
          </>
        )
      }
    >
      {refusal ? refusal.paragraphs.map((t, i) => <p key={i}>{t}</p>) : <p>{error.message}</p>}
    </Notice>
  );
}
