import type { ReactNode } from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';

export interface OptionProps {
  title: ReactNode;
  /** Ярлык рядом с названием: `[ всерьёз ]`. */
  badge?: ReactNode;
  sub?: ReactNode;
  /** Справа: цена, ярлык «бесплатно», «N в запасе». */
  right?: ReactNode;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/** Строка выбора (радио): способ ответа на «Как ответить», пакет на талоне покупки. */
export function Option({ title, badge, sub, right, selected, disabled, onSelect }: OptionProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={() => {
        haptic.select();
        onSelect();
      }}
      className={cx(
        'flex min-h-[68px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-ink disabled:cursor-default',
        selected
          ? 'border-[1.5px] border-ink bg-field'
          : 'border border-hair-strong bg-transparent',
        disabled && 'opacity-55',
      )}
    >
      <span
        aria-hidden
        className="flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink"
      >
        {selected && <span className="size-3 rounded-full bg-ink" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-serif text-[21px] leading-[26px]">{title}</span>
          {badge}
        </span>
        {sub && <span className="block text-[12.5px] leading-[17px] text-grey">{sub}</span>}
      </span>
      {right && <span className="shrink-0">{right}</span>}
    </button>
  );
}
