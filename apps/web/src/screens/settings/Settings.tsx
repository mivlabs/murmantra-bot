import type { PatchMeRequest } from '@ezokot/contracts';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { useInvalidateMe, useMe } from '../../app/me';
import { haptic } from '../../app/telegram';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CitySheet } from '../../components/CitySheet';
import { LoadingOrb } from '../../components/LoadingOrb';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { cityLabel } from '../../lib/cities';
import { cx } from '../../lib/cx';
import { toPortraitError } from '../portrait/flow';

/** Часы утреннего пуша, которые принимает сервер (`PatchMeRequest.push_hour`). */
export const PUSH_HOURS = [6, 7, 8, 9, 10, 11, 12] as const;

/**
 * Настройки: город для хорара (сменить через ту же шторку поиска), утренний пуш с картой дня
 * (включить/выключить и час по местному времени города).
 */
export function Settings() {
  const me = useMe();
  const navigate = useNavigate();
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
      <Screen veil="dim">
        <div className="flex flex-1 items-center justify-center">
          <LoadingOrb label="открываем" />
        </div>
      </Screen>
    );
  }

  return (
    <Screen veil="dim">
      <header className="mt-1">
        <div className="caps caps-on-art">профиль</div>
        <h1 className="title-on-art mt-1 text-[38px]">настройки</h1>
      </header>

      <Card variant="solid" label="город" className="flex flex-col gap-3">
        <p className="m-0">
          {d.city ? (
            <span className="font-semibold">{cityLabel(d.city)}</span>
          ) : (
            <span className="text-ink-soft">Ещё не выбран</span>
          )}
        </p>
        <p className="m-0 text-[13px] text-ink-soft">
          По нему строим карту неба для вопросов звёздам и считаем, когда у тебя утро.
        </p>
        <Button variant="secondary" onClick={() => setCityOpen(true)}>
          {d.city ? 'Сменить город' : 'Выбрать город'}
        </Button>
      </Card>

      <Card variant="solid" label="утренняя карта дня" className="flex flex-col gap-3">
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="font-semibold">Напоминать по утрам</span>
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={d.push_enabled}
            disabled={saving !== null}
            onChange={(e) => void save({ push_enabled: e.target.checked }, 'push_enabled')}
          />
          <span
            aria-hidden
            className={cx(
              'relative h-[30px] w-[52px] shrink-0 rounded-full border transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-rose-deep',
              d.push_enabled ? 'border-ink bg-ink' : 'border-line bg-[#FAF5EA]',
            )}
          >
            <span
              className={cx(
                'absolute top-[3px] h-[22px] w-[22px] rounded-full transition-[left] duration-200',
                d.push_enabled ? 'left-[25px] bg-paper' : 'left-[3px] bg-ink-soft',
              )}
            />
          </span>
        </label>
        <fieldset
          disabled={!d.push_enabled || saving !== null}
          className="m-0 flex flex-col gap-2 border-0 p-0 disabled:opacity-55"
        >
          <legend className="mb-2 text-[13px] text-ink-soft">Во сколько присылать</legend>
          <div role="radiogroup" aria-label="Час напоминания" className="flex flex-wrap gap-1.5">
            {PUSH_HOURS.map((h) => {
              const on = d.push_hour === h;
              return (
                <button
                  key={h}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => !on && void save({ push_hour: h }, 'push_hour')}
                  className={cx(
                    'min-w-[56px] cursor-pointer rounded-full border px-3 py-1.5 font-mono text-[13px] font-semibold',
                    on ? 'border-ink bg-ink text-paper' : 'border-line bg-[#FFFDF8] text-ink',
                  )}
                >
                  {String(h).padStart(2, '0')}:00
                </button>
              );
            })}
          </div>
          <p className="m-0 text-[12.5px] text-ink-soft">По времени твоего города ({d.tz}).</p>
        </fieldset>
      </Card>

      <div className="flex-1" />
      <Button variant="secondary" onClick={() => void navigate('/')}>
        На главную
      </Button>

      <CitySheet
        open={cityOpen}
        onClose={() => setCityOpen(false)}
        onSaved={() => {
          setCityOpen(false);
          toast.show('Город сохранён');
        }}
        note="Новые вопросы звёздам будем считать по этому городу."
      />
    </Screen>
  );
}
