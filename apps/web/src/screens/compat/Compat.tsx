import { PARTNER_NAME_MAX } from '@ezokot/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiRequestError } from '../../api/client';
import { haptic, shareInvite } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DateFields } from '../../components/DateFields';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { Tile } from '../../components/Tile';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { checkBirthDate, isoToParts, type DateParts } from '../../lib/birthDate';
import { pairPath, pairSubtitle, pairTitle } from '../../lib/compat';

export const COMPAT_PAIRS_KEY = ['compat', 'pairs'] as const;

/**
 * Совместимость (docs/business-processes.md 2.6): пригласить по ссылке (вирусный путь) или
 * ввести дату второго человека вручную. Ниже пары, которые уже посчитаны.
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
      if (res === 'copied') toast.show('Ссылка скопирована, отправь её подруге');
      else if (res === 'unsupported') toast.show(inv.link, 'info', 8000);
      else if (res === 'shared') haptic.success();
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  return (
    <Screen veil="dim">
      <header className="mt-2">
        <div className="caps caps-on-art">матрица пары</div>
        <h1 className="title-on-art mt-1 text-[38px]">совместимость</h1>
      </header>

      <Card label="как это работает">
        <p className="m-0">
          Матрица пары считается по двум датам рождения: центр пары, линия отношений и общая задача.
          Короткий разбор бесплатно, полный открывается для вас обеих.
        </p>
      </Card>

      <div className="flex flex-col gap-2.5">
        <Button size="lg" loading={invite.isPending} onClick={() => invite.mutate()}>
          Пригласить по ссылке ✦
        </Button>
        <Button variant="secondary" onClick={() => setManualOpen(true)}>
          Ввести дату вручную
        </Button>
        <p className="caps caps-on-art m-0 text-center text-[10.5px]">
          подруга откроет ссылку, и вы обе увидите разбор
        </p>
      </div>

      {pairs.data && pairs.data.items.length > 0 && (
        <section aria-label="твои пары" className="flex flex-col gap-2.5">
          <div className="caps caps-on-art">твои пары</div>
          {pairs.data.items.map((p) => (
            <Tile
              key={p.pair_id}
              icon="♡"
              title={pairTitle(p.partner_name)}
              subtitle={pairSubtitle(p)}
              onClick={() => void navigate(pairPath(p.pair_id))}
            />
          ))}
        </section>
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

/** Шторка «я и он»: имя и дата второго человека. Дата нужна только для расчёта. */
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
    const nErr = trimmed ? null : 'Напиши, как его или её зовут';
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
    <Sheet open={open} onClose={onClose} caption="без ссылки" title="Дата второго человека">
      <form className="flex flex-col gap-[11px]" onSubmit={submit} noValidate>
        <div className="flex flex-col gap-1.5">
          <label className="caps text-ink-soft" htmlFor={nameId}>
            имя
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
          {nameError && <p className="m-0 text-[13px] text-rose-text">{nameError}</p>}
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
            {...(dateError ? { describedBy: errId } : {})}
            onChange={(v) => {
              setDate(v);
              setDateError(null);
            }}
          />
          {dateError ? (
            <p id={errId} role="alert" className="m-0 text-[13px] text-rose-text">
              {dateError}
            </p>
          ) : (
            <p className="m-0 text-[13px] leading-snug text-ink-soft">
              Дату видишь только ты, второму человеку ничего не придёт.
            </p>
          )}
        </div>
        <Button type="submit" loading={create.isPending}>
          Посчитать пару
        </Button>
      </form>
    </Sheet>
  );
}
