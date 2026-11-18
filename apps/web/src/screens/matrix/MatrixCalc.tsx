import { calcMatrix, getSku } from '@ezokot/core/browser';
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { ONBOARDING_PATH } from '../../app/Gate';
import { useMe } from '../../app/me';
import { needsOnboarding, useSession } from '../../app/session';
import { Label, ListSection, PriceRow, RowValue } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { DateFields } from '../../components/DateFields';
import { MatrixChart } from '../../components/MatrixChart';
import { MatrixKey } from '../../components/MatrixKey';
import { Price, Tag } from '../../components/marks';
import { PaywallSheet } from '../../components/PaywallSheet';
import { Screen } from '../../components/Screen';
import { track } from '../../lib/analytics';
import { isoToParts, type DateParts } from '../../lib/birthDate';
import { COMPAT_PATH } from '../../lib/compat';
import { checkCalcDate } from '../../lib/matrixChart';
import { S } from '../../lib/text';
import { useFullMatrix } from './useFullMatrix';

const FULL_MATRIX_STARS = getSku('matrix_full').stars;
const COMPAT_STARS = getSku('compat_full').stars;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Бесплатный калькулятор матрицы: любая дата, схема и числа сразу, без звёзд и без ИИ. Числа
 * считает та же чистая функция `calcMatrix` из core, что и сервер; сервер этому результату не
 * доверяет и для платного толкования считает матрицу сам по дате из профиля. Толкование своей
 * даты продаётся как полная матрица, для чужой даты ведём в совместимость.
 */
export function MatrixCalc() {
  const navigate = useNavigate();
  const session = useSession();
  const me = useMe();
  const fullMatrix = useFullMatrix();
  const ownIso = me.data?.birth_date ?? session.data?.birth_date ?? null;
  const onboarded = session.data ? !needsOnboarding(session.data) : false;

  const [date, setDate] = useState<DateParts>(() => isoToParts(ownIso));
  const [touched, setTouched] = useState(false);
  // Профиль догрузился позже первого кадра: подставляем свою дату, пока поля не трогали.
  useEffect(() => {
    if (!touched && ownIso) setDate(isoToParts(ownIso));
  }, [ownIso, touched]);

  const check = checkCalcDate(date);
  // Расчёт копеечный, считаем на каждом кадре.
  const matrix = check.ok && check.date ? calcMatrix(check.date) : null;
  const iso = check.date ? `${check.date.y}-${pad(check.date.m)}-${pad(check.date.d)}` : null;
  const own = iso !== null && iso === ownIso;

  useEffect(() => {
    if (iso) track('matrix_calc_viewed', { own }, `matrix_calc_viewed:${iso}`);
  }, [iso, own]);

  const fieldsId = useId();
  const labelId = useId();
  const errId = useId();
  const fullInStock = (me.data?.balances?.matrix_full ?? 0) > 0;
  const dateCaption = check.date ? `${pad(check.date.d)}.${pad(check.date.m)}.${check.date.y}` : '';

  return (
    <Screen where={S.matrix.calc_title}>
      <header className="mt-4 shrink-0">
        <Label>{S.matrix.calc_label}</Label>
        <h1 className="title mt-1">{S.matrix.calc_heading}</h1>
        <p className="reading mt-2.5">{S.matrix.calc_text}</p>
      </header>

      <section className="mt-4 shrink-0">
        <div className="flex items-baseline justify-between gap-3">
          <label id={labelId} htmlFor={fieldsId} className="label">
            {S.matrix.calc_date_label}
          </label>
          {ownIso && !own && (
            <button
              type="button"
              className="label cursor-pointer border-0 bg-transparent p-0 text-blue"
              onClick={() => {
                setTouched(true);
                setDate(isoToParts(ownIso));
              }}
            >
              {S.matrix.calc_mine}
            </button>
          )}
        </div>
        <div className="mt-2">
          <DateFields
            id={fieldsId}
            labelledBy={labelId}
            value={date}
            onChange={(v) => {
              setTouched(true);
              setDate(v);
            }}
            invalid={Boolean(check.error)}
            describedBy={check.error ? errId : undefined}
          />
        </div>
        {check.error && (
          <p id={errId} role="alert" className="note mt-2 text-red-text">
            {check.error}
          </p>
        )}
      </section>

      {matrix ? (
        <>
          {/* Схема и дата одним блоком: его удобно снять скриншотом целиком. */}
          <figure className="m-0 mt-5 shrink-0 border border-ink bg-field px-3 pt-3 pb-2">
            <figcaption className="flex items-baseline justify-between">
              <span className="label">{S.matrix.chart_label}</span>
              <span className="font-serif text-[17px] leading-[22px] font-bold">{dateCaption}</span>
            </figcaption>
            <MatrixChart key={iso} matrix={matrix} animate className="mx-auto mt-1 max-w-[400px]" />
            <div className="label pb-1 text-center text-[9.5px]">мурмантра · матрица судьбы</div>
          </figure>

          <MatrixKey matrix={matrix} className="mt-6" />

          <ListSection title={S.matrix.calc_interpretation} className="mt-6 pb-2">
            {!onboarded ? (
              <>
                <p className="note mt-2">{S.matrix.calc_interpretation_text}</p>
                <Button className="mt-3" onClick={() => void navigate(ONBOARDING_PATH)}>
                  Подписать календарь
                </Button>
              </>
            ) : own ? (
              <>
                <PriceRow
                  stamp="matrix"
                  title={S.matrix.full_title}
                  value={
                    fullInStock ? (
                      <Tag>{S.ladder.from_stock}</Tag>
                    ) : (
                      <Price stars={FULL_MATRIX_STARS} />
                    )
                  }
                  busy={fullMatrix.busy}
                  onClick={() => void fullMatrix.start()}
                />
                <p className="note">{S.matrix.calc_interpretation_text}</p>
              </>
            ) : (
              <>
                <PriceRow
                  stamp="pair"
                  title={S.home.pricelist_compat}
                  value={<Price stars={COMPAT_STARS} />}
                  onClick={() => void navigate(COMPAT_PATH)}
                />
                <p className="note">{S.matrix.calc_other_text}</p>
              </>
            )}
          </ListSection>
        </>
      ) : (
        !check.error && (
          <p className="voice mt-6 shrink-0">
            <RowValue>{S.matrix.calc_empty}</RowValue>
          </p>
        )
      )}

      <PaywallSheet {...fullMatrix.sheet} note={S.matrix.full_text} />
    </Screen>
  );
}
