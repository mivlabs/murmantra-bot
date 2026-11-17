import { PARTNER_NAME_MAX } from '@ezokot/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiRequestError } from '../../api/client';
import { haptic, shareInvite } from '../../app/telegram';
import { Label, ListSection, PriceRow, RowValue } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { DateFields } from '../../components/DateFields';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { checkBirthDate, isoToParts, type DateParts } from '../../lib/birthDate';
import { pairPath, pairSubtitle, pairTitle } from '../../lib/compat';
import { S } from '../../lib/text';

export const COMPAT_PAIRS_KEY = ['compat', 'pairs'] as const;

/**
 * Совместимость (docs/business-processes.md 2.6): отправить ссылку (второй человек введёт свою
 * дату сам) или ввести дату вручную. Ниже пары, которые уже посчитаны.
 */
export function Compat() {
  const navigate = useNavigate();
  const toast = useToast();
  const [manualOpen, setManualOpen] = useState(false);
  const pairs = useQuery({
    queryKey: COMPAT_PAIRS_KEY,
    queryFn: ({ signal }) => api.compatPairs(signal),
  });

  const invite = useMutation({
    mutationFn: () => api.createInvite(),
    onSuccess: async (inv) => {
      track('compat_invite_shared');
      const res = await shareInvite({
        preparedId: inv.prepared_message_id,
        link: inv.link,
        text: inv.share_text,
      });
      if (res === 'copied') toast.show('Ссылка скопирована. Отправь её в чат.');
      else if (res === 'unsupported') toast.show(inv.link, 'info', 8000);
      else if (res === 'shared') {
        haptic.success();
        toast.show(S.compat.waiting, 'info', 6000);
      }
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  return (
    <Screen where={S.compat.title}>
      <header className="mt-4 shrink-0">
        <Label>По двум датам рождения</Label>
        <h1 className="title mt-1">{S.compat.title}</h1>
        <p className="reading mt-2.5">{S.compat.text}</p>
      </header>

      <section className="mt-5 flex shrink-0 flex-col gap-2.5">
        <Button loading={invite.isPending} onClick={() => invite.mutate()}>
          {S.compat.by_link}
        </Button>
        <p className="note">{S.compat.by_link_text}</p>
        <Button variant="secondary" className="mt-2" onClick={() => setManualOpen(true)}>
          {S.compat.by_date}
        </Button>
        <p className="note">{S.compat.by_date_text}</p>
      </section>

      {pairs.data && pairs.data.items.length > 0 && (
        <ListSection title="Твои пары" className="mt-6">
          {pairs.data.items.map((p) => (
            <PriceRow
              key={p.pair_id}
              stamp="pair"
              title={pairTitle(p.partner_name)}
              value={<RowValue>{pairSubtitle(p)}</RowValue>}
              onClick={() => void navigate(pairPath(p.pair_id))}
            />
          ))}
        </ListSection>
      )}

      <ManualSheet
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onCreated={(pairId) => {
          setManualOpen(false);
          void navigate(pairPath(pairId));
        }}
      />
    </Screen>
  );
}

/** Талон «без ссылки»: имя и дата второго человека. Дата нужна только для расчёта. */
function ManualSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (pairId: string) => void;
}) {
  const [name, setName] = useState('');
  const [date, setDate] = useState<DateParts>(() => isoToParts(null));
  const [nameError, setNameError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const nameId = useId();
  const dateId = useId();
  const dateLabelId = useId();
  const errId = useId();
  const toast = useToast();

  const create = useMutation({
    mutationFn: (body: { partner_name: string; partner_birth: string }) =>
      api.createManualPair(body),
    onSuccess: (res) => {
      haptic.success();
      onCreated(res.pair_id);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code === 'validation_error') {
        setDateError(err.message);
        haptic.error();
      } else toast.show(err.message, 'error');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const nErr = trimmed ? null : 'Напиши имя второго человека.';
    const d = checkBirthDate(date);
    setNameError(nErr);
    setDateError(d.ok ? null : d.error);
    if (nErr || !d.ok) {
      haptic.error();
      return;
    }
    create.mutate({ partner_name: trimmed, partner_birth: d.iso });
  };

  return (
    <Sheet open={open} onClose={onClose} label="Без ссылки" title="Дата второго человека">
      <form className="mt-4 flex flex-col gap-3.5" onSubmit={submit} noValidate>
        <div className="flex flex-col gap-1.5">
          <label className="label" htmlFor={nameId}>
            Имя
          </label>
          <input
            id={nameId}
            className="field-input"
            value={name}
            maxLength={PARTNER_NAME_MAX}
            autoComplete="off"
            enterKeyHint="next"
            aria-invalid={!!nameError || undefined}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
          />
          {nameError && <p className="note text-red-text!">{nameError}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <label id={dateLabelId} className="label" htmlFor={dateId}>
            Дата рождения
          </label>
          <DateFields
            id={dateId}
            value={date}
            labelledBy={dateLabelId}
            invalid={!!dateError}
            {...(dateError ? { describedBy: errId } : {})}
            onChange={(v) => {
              setDate(v);
              setDateError(null);
            }}
          />
          {dateError ? (
            <p id={errId} role="alert" className="note text-red-text!">
              {dateError}
            </p>
          ) : (
            <p className="note">Дату видишь только ты. Второму человеку ничего не придёт.</p>
          )}
        </div>
        <Button type="submit" loading={create.isPending}>
          Посчитать пару
        </Button>
      </form>
    </Sheet>
  );
}
