import { PUSH_HOUR_MAX, PUSH_HOUR_MIN, type PatchMeRequest } from '@ezokot/contracts';
import { useState, type ReactNode } from 'react';
import { api } from '../../api/client';
import { useInvalidateMe, useMe } from '../../app/me';
import { haptic } from '../../app/telegram';
import { Label, ListSection, PriceRow, RowValue } from '../../components/Blocks';
import { CitySheet } from '../../components/CitySheet';
import { LoadingFill } from '../../components/Loading';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { cityLabel } from '../../lib/cities';
import { cx } from '../../lib/cx';
import { S } from '../../lib/text';
import { toPortraitError } from '../portrait/flow';

/** Часы утреннего листка, которые принимает сервер (`PatchMeRequest.push_hour`). */
export const PUSH_HOURS: readonly number[] = Array.from(
  { length: PUSH_HOUR_MAX - PUSH_HOUR_MIN + 1 },
  (_, i) => PUSH_HOUR_MIN + i,
);

/**
 * Настройки: утренний листок (присылать или нет и во сколько по местному времени), город для
 * карты неба (та же шторка поиска, что перед вопросом звёздам) и оговорка о сервисе.
 */
export function Settings() {
  const me = useMe();
  const toast = useToast();
  const invalidateMe = useInvalidateMe();
  const [cityOpen, setCityOpen] = useState(false);
  const [saving, setSaving] = useState<keyof PatchMeRequest | null>(null);

  const save = async (patch: PatchMeRequest, field: keyof PatchMeRequest) => {
    if (saving) return;
    setSaving(field);
    try {
      await api.patchMe(patch);
      haptic.select();
      invalidateMe();
    } catch (err) {
      toast.show(toPortraitError(err).message, 'error');
    } finally {
      setSaving(null);
    }
  };

  const d = me.data;
  if (!d) {
    return (
      <Screen where="Настройки">
        <LoadingFill label="открываем" />
      </Screen>
    );
  }

  return (
    <Screen where="Настройки">
      <header className="mt-4 shrink-0">
        <Label>Календарь {d.display_name ? `· ${d.display_name}` : ''}</Label>
        <h1 className="title mt-1">Настройки</h1>
      </header>

      <ListSection title={S.settings.push_title} className="mt-5">
        <div role="radiogroup" aria-label={S.settings.push_title} className="mt-3 flex gap-2">
          <Choice
            on={d.push_enabled}
            disabled={saving !== null}
            onClick={() => void save({ push_enabled: true }, 'push_enabled')}
          >
            {S.settings.push_daily}
          </Choice>
          <Choice
            on={!d.push_enabled}
            disabled={saving !== null}
            onClick={() => void save({ push_enabled: false }, 'push_enabled')}
          >
            {S.settings.push_off}
          </Choice>
        </div>
        <fieldset
          disabled={!d.push_enabled || saving !== null}
          className="m-0 mt-4 border-0 p-0 disabled:opacity-50"
        >
          <legend className="label p-0">{S.settings.push_time}</legend>
          <div role="radiogroup" aria-label={S.settings.push_time} className="mt-2 flex gap-2">
            {PUSH_HOURS.map((h) => (
              <Choice
                key={h}
                on={d.push_hour === h}
                onClick={() => void save({ push_hour: h }, 'push_hour')}
              >
                {h}:00
              </Choice>
            ))}
          </div>
        </fieldset>
        <p className="note mt-2.5">
          По времени твоего города. Если несколько дней не открывать календарь, листок сам станет
          приходить реже: сначала только в красные дни, потом замолчит.
        </p>
      </ListSection>

      <ListSection title={S.settings.city} className="mt-6">
        <PriceRow
          stamp="stars"
          title={d.city ? cityLabel(d.city) : 'Не выбран'}
          value={<RowValue>{d.city ? 'сменить' : 'выбрать'}</RowValue>}
          onClick={() => setCityOpen(true)}
        />
        <p className="note">
          По нему строится карта неба для вопросов звёздам и считается, когда у тебя утро.
        </p>
      </ListSection>

      <ListSection title="Данные" className="mt-6">
        <p className="reading mt-3">
          Удалить имя, дату рождения и историю можно командой /deleteme в чате с ботом. Вопросы об
          оплате и возвратах: команда /paysupport там же.
        </p>
      </ListSection>

      <p className="note mt-auto pt-6 pb-2">{S.settings.disclaimer}</p>

      <CitySheet
        open={cityOpen}
        onClose={() => setCityOpen(false)}
        onSaved={() => {
          setCityOpen(false);
          toast.show('Город сохранён.');
        }}
        note="Новые вопросы звёздам будем считать по этому городу."
      />
    </Screen>
  );
}

/** Пилюля выбора (радио): выбранная залита чернилами. */
function Choice({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={() => !on && onClick()}
      className={cx(
        'h-10 min-w-[56px] flex-1 cursor-pointer rounded-[20px] border px-3 font-sans text-[13px] font-semibold whitespace-nowrap tabular-nums disabled:cursor-default',
        on ? 'border-ink bg-ink text-paper' : 'border-ink bg-transparent text-ink active:bg-field',
      )}
    >
      {children}
    </button>
  );
}
