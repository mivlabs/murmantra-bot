import type { AddressForm } from '@ezokot/contracts';
import type { ReactNode } from 'react';
import { cx } from '../lib/cx';
import { S } from '../lib/text';

/** Пилюля выбора (радио): выбранная залита чернилами. */
export function Choice({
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

const ADDRESS_OPTIONS: readonly { value: AddressForm; label: string }[] = [
  { value: 'f', label: S.onboarding.address_f },
  { value: 'm', label: S.onboarding.address_m },
  { value: 'neutral', label: S.onboarding.address_neutral },
];

/** В каком роде писать о человеке в ответах. Пока не выбрано, сервер пишет без рода. */
export function AddressChoice({
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  value: AddressForm | null;
  onChange: (v: AddressForm) => void;
  disabled?: boolean;
  labelledBy: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex gap-2">
      {ADDRESS_OPTIONS.map((o) => (
        <Choice
          key={o.value}
          on={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Choice>
      ))}
    </div>
  );
}
