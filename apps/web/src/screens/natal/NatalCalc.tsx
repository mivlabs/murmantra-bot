import type { City, NatalChartResponse, NatalRequest } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../api/client';
import { useMe } from '../../app/me';
import { useSession } from '../../app/session';
import { Label, ListSection, PriceRow } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { CitySheet } from '../../components/CitySheet';
import { DateFields } from '../../components/DateFields';
import { Price, Tag } from '../../components/marks';
import { NatalWheel } from '../../components/NatalWheel';
import { PaywallSheet } from '../../components/PaywallSheet';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { isoToParts, type DateParts } from '../../lib/birthDate';
import { cityLabel } from '../../lib/cities';
import { cx } from '../../lib/cx';
import { checkCalcDate } from '../../lib/matrixChart';
import { bigThree, NATAL_GLYPHS, natalRows, parseTime, signOfLon } from '../../lib/natal';
import { S } from '../../lib/text';
import { toPortraitError } from '../portrait/flow';
import { useNatalReading } from './useNatalReading';

const NATAL_STARS = getSku('natal_full').stars;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Бесплатный калькулятор натальной карты: дата, время (или «не знаю»), город рождения из
 * справочника. Карту считает сервер (`POST /natal`, ничего не сохраняет), экран рисует колесо,
 * большую тройку и таблицу планет. Толкование за звёзды будет отдельным шагом.
 */
export function NatalCalc() {
  const session = useSession();
  const me = useMe();
  const toast = useToast();
  const ownIso = me.data?.birth_date ?? session.data?.birth_date ?? null;
  const [date, setDate] = useState<DateParts>(() => isoToParts(ownIso));
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched && ownIso) setDate(isoToParts(ownIso));
  }, [ownIso, touched]);
  const [time, setTime] = useState('');
  const [noTime, setNoTime] = useState(false);
  const [city, setCity] = useState<City | null>(null);
  const [cityOpen, setCityOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const reading = useNatalReading();
  const inStock = (me.data?.balances?.natal ?? 0) > 0;

  const dateLabelId = useId();
  const dateId = useId();
  const timeId = useId();
  const errId = useId();

  const build = useMutation({
    mutationFn: (body: NatalRequest) => api.natal(body),
    onSuccess: (chart) => {
      track('natal_calc_viewed', { time_known: chart.time_known });
      requestAnimationFrame(() =>
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      );
    },
    onError: (err) => toast.show(toPortraitError(err).message, 'error'),
  });

  const submit = () => {
    const d = checkCalcDate(date);
    if (!d.ok || !d.date) {
      setError(d.error ?? 'Введи дату полностью: день, месяц и год');
      return;
    }
    const t = noTime ? null : parseTime(time);
    if (!noTime && !t) {
      setError(S.natal.need_time);
      return;
    }
    if (!city) {
      setError(S.natal.need_city);
      return;
    }
    setError(null);
    build.mutate({
      birth_date: `${d.date.y}-${pad(d.date.m)}-${pad(d.date.d)}`,
      birth_time: t,
      city_id: city.id,
    });
  };

  const chart = build.data;
  const chartReq = build.variables;

  return (
    <Screen where={S.natal.title}>
      <header className="mt-4 shrink-0">
        <Label>{S.natal.label}</Label>
        <h1 className="title mt-1">{S.natal.heading}</h1>
        <p className="reading mt-2.5">{S.natal.text}</p>
      </header>

      <section className="mt-4 flex shrink-0 flex-col gap-4">
        <div>
          <label id={dateLabelId} htmlFor={dateId} className="label">
            {S.natal.date_label}
          </label>
          <div className="mt-2">
            <DateFields
              id={dateId}
              labelledBy={dateLabelId}
              value={date}
              onChange={(v) => {
                setTouched(true);
                setDate(v);
              }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={timeId} className="label">
              {S.natal.time_label}
            </label>
            <button
              type="button"
              aria-pressed={noTime}
              className={cx(
                'label cursor-pointer border-0 bg-transparent p-0',
                noTime ? 'text-ink' : 'text-blue',
              )}
              onClick={() => setNoTime((v) => !v)}
            >
              {noTime ? '✓ ' : ''}
              {S.natal.time_unknown}
            </button>
          </div>
          <input
            id={timeId}
            type="time"
            value={noTime ? '' : time}
            disabled={noTime}
            onChange={(e) => setTime(e.target.value)}
            className="mt-2 h-12 w-[200px] border-0 border-b border-ink bg-transparent font-serif text-[30px] text-ink outline-none disabled:opacity-40"
          />
          {noTime && <p className="note mt-2">{S.natal.time_unknown_note}</p>}
        </div>

        <div>
          <div className="label">{S.natal.city_label}</div>
          <button
            type="button"
            onClick={() => setCityOpen(true)}
            className="mt-2 flex h-12 w-full cursor-pointer items-baseline gap-2 border-0 border-b border-ink bg-transparent px-0 pt-2 text-left text-ink"
          >
            <span className={cx('min-w-0 truncate font-serif text-[20px]', !city && 'text-grey')}>
              {city ? cityLabel(city) : S.natal.city_pick}
            </span>
          </button>
        </div>

        {error && (
          <p id={errId} role="alert" className="note text-red-text">
            {error}
          </p>
        )}
        <Button loading={build.isPending} onClick={submit}>
          {S.natal.build}
        </Button>
      </section>

      {chart && (
        <div ref={resultRef} className="scroll-mt-4">
          <NatalResult chart={chart} />
          {chartReq && (
            <ListSection title={S.natal.interpretation} className="mt-6 pb-2">
              <PriceRow
                stamp="stars"
                title={S.natal.full_row}
                value={inStock ? <Tag>{S.ladder.from_stock}</Tag> : <Price stars={NATAL_STARS} />}
                busy={reading.busy}
                onClick={() => void reading.start(chartReq)}
              />
              <p className="note">
                {chart.time_known ? S.natal.full_text : S.natal.full_no_time_text}
              </p>
            </ListSection>
          )}
        </div>
      )}

      <PaywallSheet {...reading.sheet} note={S.natal.full_text} />

      <CitySheet
        open={cityOpen}
        onClose={() => setCityOpen(false)}
        title={S.natal.city_sheet_title}
        label={S.natal.city_sheet_label}
        note={S.natal.city_sheet_note}
        onPick={(c) => {
          setCity(c);
          setCityOpen(false);
        }}
      />
    </Screen>
  );
}

function momentCaption(chart: NatalChartResponse): string {
  // Местное время рождения по поясу города, как ввели.
  const d = new Date(chart.moment_utc);
  const fmt = new Intl.DateTimeFormat('ru-RU', {
    timeZone: chart.city.tz,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(chart.time_known ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
  return `${fmt.format(d).replace(',', '')} · ${chart.city.name_ru}`;
}

function NatalResult({ chart }: { chart: NatalChartResponse }) {
  const rows = natalRows(chart);
  const three = bigThree(chart);
  return (
    <>
      <figure className="m-0 mt-6 shrink-0 border border-ink bg-field px-3 pt-3 pb-2">
        <figcaption className="flex items-baseline justify-between gap-3">
          <span className="label">{S.natal.chart_label}</span>
          <span className="truncate font-serif text-[15px] leading-5 font-bold">
            {momentCaption(chart)}
          </span>
        </figcaption>
        <NatalWheel chart={chart} className="mt-2" />
        <div className="label pt-1 pb-1 text-center text-[9.5px]">мурмантра · натальная карта</div>
      </figure>

      <ListSection title={S.natal.big_three} className="mt-6">
        <dl className="m-0 mt-2 grid grid-cols-3 gap-x-3">
          {three.map((b) => (
            <div key={b.title} className="flex flex-col">
              <dt className="label text-[10px]">{b.title}</dt>
              <dd className="m-0 font-serif text-[21px] leading-7">{b.sign}</dd>
            </div>
          ))}
        </dl>
      </ListSection>

      <ListSection title={S.natal.planets} className="mt-6">
        <ul className="m-0 list-none p-0">
          {rows.map((r) => (
            <li key={r.id} className="flex min-h-[38px] items-baseline gap-2 py-1.5">
              <span aria-hidden className="w-5 shrink-0 text-center text-[16px]">
                {NATAL_GLYPHS[r.id]}︎
              </span>
              <span className="min-w-0 font-serif text-[17px] leading-[22px]">
                {r.name}
                {r.retrograde && <span className="text-grey italic"> R</span>}
              </span>
              <span aria-hidden className="leader" />
              <span className="shrink-0 text-right font-serif text-[17px] leading-[22px]">
                <b>{r.sign}</b> <span className="text-grey">{r.degree}</span>
                {r.house !== null && (
                  <span className="text-grey italic">
                    {' '}
                    · {r.house} {S.natal.house}
                  </span>
                )}
              </span>
            </li>
          ))}
          {chart.asc !== null && chart.mc !== null && (
            <>
              <AngleRow title="Асцендент" lon={chart.asc} />
              <AngleRow title="MC" lon={chart.mc} />
            </>
          )}
        </ul>
      </ListSection>

      <p className="note mt-3">
        {chart.house_system === null
          ? S.natal.no_time_note
          : chart.house_system === 'placidus'
            ? S.natal.houses_note
            : S.natal.houses_note_north}
      </p>
    </>
  );
}

function AngleRow({ title, lon }: { title: string; lon: number }) {
  const s = signOfLon(lon);
  return (
    <li className="flex min-h-[38px] items-baseline gap-2 py-1.5">
      <span aria-hidden className="w-5 shrink-0" />
      <span className="min-w-0 font-serif text-[17px] leading-[22px]">{title}</span>
      <span aria-hidden className="leader" />
      <span className="shrink-0 text-right font-serif text-[17px] leading-[22px]">
        <b>{s.sign}</b> <span className="text-grey">{s.degree}</span>
      </span>
    </li>
  );
}
