import { DISPLAY_NAME_MAX } from '@ezokot/contracts';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../api/client';
import { useSession, useSetSession } from '../app/session';
import { haptic } from '../app/telegram';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { CardArt } from '../components/CardArt';
import { DateFields } from '../components/DateFields';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { checkBirthDate, isoToParts, type DateParts } from '../lib/birthDate';

/** Веер обложки: три карты колоды, как в концепте. */
const FAN = ['major-17-star', 'major-19-sun', 'major-18-moon'] as const;

/**
 * Онбординг (docs/business-processes.md 2.1): имя (из Telegram) и дата рождения, одна кнопка.
 * После ответа сервера Gate сразу открывает портрет, запрос портрета уходит без лишних тапов.
 */
export function Onboarding() {
  const session = useSession();
  const setSession = useSetSession();
  const toast = useToast();
  const me = session.data;

  const [name, setName] = useState(() => me?.display_name ?? me?.first_name ?? '');
  const [date, setDate] = useState<DateParts>(() => isoToParts(me?.birth_date));
  const [dateError, setDateError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameId = useId();
  const dateId = useId();
  const hintId = useId();
  const dateLabelId = useId();
  const dateErrorId = useId();
  const nameErrorId = useId();

  useEffect(() => track('onboarding_started', {}, 'onboarding_started'), []);

  const submit = useMutation({
    mutationFn: (body: { display_name: string; birth_date: string }) => api.onboarding(body),
    onSuccess: (updated) => {
      // onboarding_completed пишет сервер в транзакции онбординга (modules/users/onboarding.ts).
      haptic.success();
      // Профиль с датой рождения: Gate сам уводит на портрет (один переход, без лишних тапов).
      setSession(updated);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code === 'validation_error') {
        // Сервер проверяет дату теми же правилами; его текст точнее, показываем под полем.
        setDateError(err.message);
        haptic.error();
      } else {
        toast.show(err.message, 'error');
      }
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const nErr = trimmed ? null : 'Напиши, как к тебе обращаться';
    const d = checkBirthDate(date);
    setNameError(nErr);
    setDateError(d.ok ? null : d.error);
    if (nErr || !d.ok) {
      haptic.error();
      return;
    }
    submit.mutate({ display_name: trimmed, birth_date: d.iso });
  };

  return (
    <Screen bleed>
      <div
        role="img"
        aria-label="Три карты колоды: Звезда, Солнце, Луна"
        className="relative h-[calc(var(--safe-top)+var(--content-top)+330px)] flex-none"
      >
        <div
          className="absolute inset-x-0 flex justify-center"
          style={{ top: 'calc(var(--safe-top) + var(--content-top) + 28px)' }}
        >
          {FAN.map((id, i) => (
            <CardArt
              key={id}
              cardId={id}
              className={
                i === 1
                  ? 'z-[1] -mx-[20px] w-[124px]'
                  : `-mx-[20px] w-[112px] translate-y-[22px] ${i === 0 ? '-rotate-12' : 'rotate-12'}`
              }
            />
          ))}
        </div>
        <h1 className="title-on-art absolute bottom-[22px] left-[18px] z-[1] text-[44px]">
          мурмантра
        </h1>
        <div className="caps caps-on-art absolute bottom-0 left-5 z-[1]">
          таро · матрица судьбы · хорар
        </div>
      </div>

      <form className="flex flex-1 flex-col gap-3 px-[18px]" onSubmit={onSubmit} noValidate>
        <Card label="с чего начнём">
          <p className="m-0">
            По дате рождения рассчитаем твою матрицу судьбы: три главные энергии и сильные стороны.
            Это бесплатно и займёт минуту.
          </p>
        </Card>
        <Card variant="solid" className="flex flex-col gap-[11px]">
          <div className="flex flex-col gap-1.5">
            <label className="caps text-ink-soft" htmlFor={nameId}>
              как тебя зовут
            </label>
            <input
              id={nameId}
              className="field-input"
              value={name}
              maxLength={DISPLAY_NAME_MAX}
              autoComplete="given-name"
              enterKeyHint="next"
              aria-invalid={!!nameError || undefined}
              aria-describedby={nameError ? nameErrorId : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
            />
            {nameError && (
              <p id={nameErrorId} className="m-0 text-[13px] text-rose-text">
                {nameError}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label id={dateLabelId} className="caps text-ink-soft" htmlFor={dateId}>
              дата рождения
            </label>
            <DateFields
              id={dateId}
              value={date}
              labelledBy={dateLabelId}
              invalid={!!dateError}
              describedBy={dateError ? dateErrorId : hintId}
              onChange={(v) => {
                setDate(v);
                setDateError(null);
              }}
            />
            {dateError ? (
              <p id={dateErrorId} role="alert" className="m-0 text-[13px] text-rose-text">
                {dateError}
              </p>
            ) : (
              <p id={hintId} className="m-0 text-[13px] leading-snug text-ink-soft">
                Дата нужна только для расчёта матрицы. Никому её не покажем.
              </p>
            )}
          </div>
        </Card>
        <Button type="submit" size="lg" loading={submit.isPending}>
          Узнать, кто я ✦
        </Button>
        <div className="caps caps-on-art text-center text-[10.5px]">
          бесплатно · время и город не нужны
        </div>
      </form>
    </Screen>
  );
}
