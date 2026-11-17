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
        'h-10 min-w-0 flex-1 cursor-pointer rounded-[20px] border px-1.5 font-sans min-[360px]:min-w-[56px] min-[360px]:px-3 text-[13px] font-semibold whitespace-nowrap tabular-nums disabled:cursor-default',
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

/**
 * В каком роде писать о человеке в ответах: три равные пилюли-слова. В анкете выбор обязателен
 * (сначала ничего не отмечено, род за человека не угадываем).
 */
export function AddressChoice({
  value,
  onChange,
  disabled,
  labelledBy,
  describedBy,
  invalid,
}: {
  value: AddressForm | null;
  onChange: (v: AddressForm) => void;
  disabled?: boolean;
  labelledBy: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required
      className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-[7px]"
    >
      {ADDRESS_OPTIONS.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => !on && onChange(o.value)}
            className={cx(
              'h-11 cursor-pointer rounded-[22px] border p-0 font-sans text-[11px] leading-[14px] font-semibold tracking-[0.06em] whitespace-nowrap uppercase disabled:cursor-default min-[340px]:tracking-[0.1em]',
              on
                ? 'border-ink bg-ink text-paper'
                : invalid
                  ? 'border-red bg-transparent text-ink active:bg-field'
                  : 'border-ink bg-transparent text-ink active:bg-field',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
