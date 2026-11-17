import { DISPLAY_NAME_MAX, type AddressForm, type OnboardingRequest } from '@ezokot/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../api/client';
import { ME_KEY } from '../app/me';
import { useSession, useSetSession } from '../app/session';
import { haptic } from '../app/telegram';
import { Button } from '../components/Button';
import { CardArt } from '../components/CardArt';
import { AddressChoice } from '../components/Choice';
import { DateFields } from '../components/DateFields';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { checkBirthDate, isoToParts, type DateParts } from '../lib/birthDate';
import { S } from '../lib/text';

/**
 * «Подпиши календарь» (docs/business-processes.md 2.1): имя и дата рождения на титульном листе.
 * Сюда приходят после первого оторванного листка. После ответа сервера Gate сразу открывает
 * портрет, а в запас ложится подарок к первому листку.
 */
export function Onboarding() {
  const session = useSession();
  const setSession = useSetSession();
  const qc = useQueryClient();
  const toast = useToast();
  const me = session.data;

  const [name, setName] = useState(() => me?.display_name ?? me?.first_name ?? '');
  const [date, setDate] = useState<DateParts>(() => isoToParts(me?.birth_date));
  // Род обращения выбирает сам человек, за него не угадываем: без выбора анкета не уходит.
  const [address, setAddress] = useState<AddressForm | null>(() =>
    me?.onboarded || (me?.address && me.address !== 'neutral') ? (me?.address ?? null) : null,
  );
  const [addressError, setAddressError] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameId = useId();
  const dateId = useId();
  const hintId = useId();
  const dateLabelId = useId();
  const dateErrorId = useId();
  const nameErrorId = useId();
  const addressLabelId = useId();
  const addressNoteId = useId();

  useEffect(() => track('onboarding_started', {}, 'onboarding_started'), []);

  const submit = useMutation({
    mutationFn: (body: OnboardingRequest) => api.onboarding(body),
    onSuccess: (updated) => {
      // onboarding_completed пишет сервер в транзакции онбординга (modules/users/onboarding.ts).
      haptic.success();
      // Профиль с датой рождения: Gate сам уводит на портрет (один переход, без лишних тапов).
      setSession(updated);
      // В запасе появился подарок к первому листку.
      void qc.invalidateQueries({ queryKey: ME_KEY });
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
    setAddressError(address === null);
    if (nErr || !d.ok || address === null) {
      haptic.error();
      return;
    }
    submit.mutate({ display_name: trimmed, birth_date: d.iso, address });
  };

  return (
    <Screen where="Подпись" className="pb-1.5">
      <form className="flex flex-1 flex-col" onSubmit={onSubmit} noValidate>
        <section className="mt-4 shrink-0">
          <div className="label">Чтобы календарь стал твоим</div>
          <h1 className="title">{S.onboarding.sign_title}</h1>
        </section>

        <section className="mt-4 shrink-0 border-[1.5px] border-ink bg-field p-[5px]">
          <div className="border border-ink px-[18px] pt-4 pb-5">
            <div className="flex items-center gap-4">
              <CardArt cardId="back" alt="" className="-my-1 -mr-1 -ml-1.5 w-[84px] shrink-0" />
              <div className="min-w-0 flex-1">
                <label className="label block" htmlFor={nameId}>
                  Этот календарь ведёт
                </label>
                <input
                  id={nameId}
                  className={`mt-1 block h-[50px] w-full rounded-none border-0 border-b-[1.5px] bg-transparent p-0 font-serif text-[31px] text-ink outline-none ${nameError ? 'border-red' : 'border-ink'}`}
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
                {nameError ? (
                  <p id={nameErrorId} className="note mt-[5px] text-red-text!">
                    {nameError}
                  </p>
                ) : (
                  <div className="note mt-[5px]">как к тебе обращаться</div>
                )}
              </div>
            </div>
            <div className="mt-[18px] border-t border-ink pt-3.5">
              <label id={dateLabelId} className="label mb-0.5 block" htmlFor={dateId}>
                {S.onboarding.sign_birth_label}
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
              {dateError && (
                <p id={dateErrorId} role="alert" className="note mt-2 text-red-text!">
                  {dateError}
                </p>
              )}
            </div>
          </div>
        </section>

        <p id={hintId} className="mt-4 shrink-0 font-serif text-[17px] leading-[23px] italic">
          По дате посчитаем аркан твоего портрета. Это бесплатно, а дату мы никому не покажем.
        </p>

        <section className="mt-5 shrink-0 border-t border-ink pt-3.5">
          <div id={addressLabelId} className="label">
            {S.onboarding.sign_address_label}
          </div>
          <div className="mt-2.5">
            <AddressChoice
              value={address}
              labelledBy={addressLabelId}
              describedBy={addressNoteId}
              invalid={addressError}
              onChange={(v) => {
                setAddress(v);
                setAddressError(false);
              }}
            />
          </div>
          {addressError ? (
            <p id={addressNoteId} role="alert" className="note mt-2 text-red-text!">
              {S.onboarding.address_required}
            </p>
          ) : (
            <p id={addressNoteId} className="note mt-2">
              {S.onboarding.address_note}
              <br />
              {S.onboarding.address_note_change}
            </p>
          )}
        </section>

        <div className="mt-auto shrink-0 pt-5">
          <Button type="submit" loading={submit.isPending}>
            {S.onboarding.sign_cta}
          </Button>
          <div className="label mt-3 text-center">Время и город рождения не нужны</div>
        </div>
      </form>
    </Screen>
  );
}
