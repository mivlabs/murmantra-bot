import { getSku, type Portrait as PortraitData } from '@ezokot/core/browser';
import { useQueryClient } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ONBOARDING_PATH, type PortraitLocationState } from '../../app/Gate';
import { SESSION_KEY, useSession } from '../../app/session';
import { haptic } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CardArt } from '../../components/CardArt';
import { MatrixCounting } from '../../components/MatrixCounting';
import { PaywallSheet } from '../../components/PaywallSheet';
import { PriceTag } from '../../components/PriceTag';
import { Screen } from '../../components/Screen';
import { StreamText } from '../../components/StreamText';
import { track } from '../../lib/analytics';
import {
  energyLine,
  portraitFromInput,
  sectionsFromOutput,
  splitStream,
  type StreamSections,
} from '../../lib/portrait';
import { useFullMatrix } from '../matrix/useFullMatrix';
import { useShareReading } from '../share/useShareReading';
import type { PortraitError } from './flow';
import { usePortrait } from './usePortrait';

/** Цена для подписи кнопки (architecture.md: web может брать её из core/catalog для показа). */
const FULL_MATRIX_STARS = getSku('matrix_full').stars;

/**
 * Бесплатный портрет по матрице (docs/business-processes.md 2.2): три энергии сразу, как только
 * сервер прислал матрицу, затем текст стримом, совет и цитата. Готовый портрет открывается без
 * новой генерации.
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
  const qc = useQueryClient();
  const share = useShareReading();
  const fullMatrix = useFullMatrix();

  const portrait = portraitFromInput(p.input);
  const sections: StreamSections | null = p.reading?.output
    ? sectionsFromOutput(p.reading.output)
    : p.text
      ? splitStream(p.text)
      : null;
  const name = session.data?.display_name?.trim().toLowerCase();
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

  const streaming = p.phase === 'streaming';
  // Пока нет первых слов, идёт анимация расчёта; энергии и текст открываются вместе с ними.
  const counting = p.phase === 'resolving' || p.phase === 'waiting';
  const lead = counting ? undefined : portrait?.energies[0];

  return (
    <Screen veil="dim">
      {lead ? (
        <m.div
          className="mt-1 flex justify-center"
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          <CardArt cardId={lead.arcana.card_id} className="w-[128px]" />
        </m.div>
      ) : counting ? (
        <MatrixCounting className="mt-[12vh]" />
      ) : null}

      {p.phase === 'error' && p.error ? (
        <ErrorBlock error={p.error} onRetry={p.retry} onHome={() => void navigate('/')} />
      ) : (
        <>
          <h1
            className={
              counting ? 'title-on-art text-center text-[38px]' : 'title-on-art text-[38px]'
            }
          >
            {name ? `${name}, твоя матрица` : 'твоя матрица'}
          </h1>
          {portrait && !counting && <Energies portrait={portrait} />}
          {portrait && !counting && (
            <Card label="толкование" aria-busy={streaming}>
              {sections?.title && (
                <h2 className="mb-2 text-[24px] leading-[1.05] text-ink">{sections.title}</h2>
              )}
              <StreamText
                text={sections?.body ?? ''}
                streaming={streaming && sections?.section === 'body'}
              />
            </Card>
          )}
          {sections?.advice && (
            <Card label="совет">
              <p
                className={streaming && sections.section === 'advice' ? 'typing-caret m-0' : 'm-0'}
              >
                {sections.advice}
              </p>
            </Card>
          )}
          {p.phase === 'done' && sections?.quote && (
            <blockquote className="title-on-art m-0 px-2 py-1 text-center font-display text-[24px] leading-[1.1] font-bold italic">
              «{sections.quote}»
            </blockquote>
          )}
          {p.phase === 'done' && (
            <div className="mt-1 flex flex-col gap-2.5">
              <Button
                trailing={<PriceTag stars={FULL_MATRIX_STARS} tone="lilac" className="bg-paper" />}
                loading={fullMatrix.busy}
                onClick={() => void fullMatrix.start()}
              >
                Полная матрица
              </Button>
              <div className="flex gap-2.5 [&>*]:flex-1">
                <Button
                  variant="secondary"
                  onClick={() => readingId && share.open(readingId, 'matrix_portrait')}
                >
                  Поделиться
                </Button>
                <Button variant="secondary" onClick={() => void navigate('/')}>
                  На главную
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <PaywallSheet
        {...fullMatrix.sheet}
        note="Деньги, любовь, кармический хвост: вся матрица целиком."
      />
      {share.elements}
    </Screen>
  );
}

function Energies({ portrait }: { portrait: PortraitData }) {
  return (
    <Card variant="solid" className="flex flex-col gap-3">
      {portrait.energies.map((e, i) => (
        <m.div
          key={e.role}
          className="grid grid-cols-[56px_1fr] items-center gap-3"
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.15 + i * 0.12, duration: 0.4 }}
        >
          <div
            aria-hidden
            className="grid size-14 place-items-center rounded-full border border-gold font-display text-[28px] font-bold text-gold italic"
            style={{
              background: 'radial-gradient(circle, #FFFFFF, #F3EDE3 80%)',
              boxShadow: '0 0 0 4px var(--paper), 0 0 0 5px var(--line-soft), 0 0 22px #D6A0AE55',
            }}
          >
            {e.arcana.number}
          </div>
          <div className="min-w-0">
            <div className="caps text-ink-soft">{e.title}</div>
            <div className="font-display text-[25px] leading-none font-bold italic">
              <span className="sr-only">аркан {e.arcana.number}, </span>
              {e.arcana.name_ru}
            </div>
            <div className="mt-[3px] text-[13px] text-ink-soft">
              {energyLine(e.arcana.keywords_plus)}
            </div>
          </div>
        </m.div>
      ))}
    </Card>
  );
}

const ERROR_TITLES: Record<PortraitError['kind'], string> = {
  network: 'нет связи',
  safety: 'тут остановимся',
  not_onboarded: 'нужна дата рождения',
  server: 'не получилось',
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
    <div role="alert" className="flex flex-1 flex-col justify-center gap-3.5">
      <h1 className="title-on-art text-[38px]">{ERROR_TITLES[error.kind]}</h1>
      <Card label={error.kind === 'network' ? 'проверь интернет' : 'что случилось'}>
        {refusal ? (
          <div className="flex flex-col gap-2.5">
            {refusal.paragraphs.map((t, i) => (
              <p key={i} className="m-0">
                {t}
              </p>
            ))}
          </div>
        ) : (
          <p className="m-0">{error.message}</p>
        )}
      </Card>
      {error.kind === 'safety' ? (
        <Button onClick={onHome}>На главную</Button>
      ) : (
        <>
          <Button onClick={onRetry}>Попробовать ещё раз</Button>
          <Button variant="secondary" onClick={onHome}>
            На главную
          </Button>
        </>
      )}
    </div>
  );
}
