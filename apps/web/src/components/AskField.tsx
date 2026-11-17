import { useId, type FormEvent } from 'react';
import { cx } from '../lib/cx';
import { Arrow } from './marks';

export interface AskFieldProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  placeholder: string;
  /** Имя поля для скринридера. */
  label: string;
  maxLength?: number;
  disabled?: boolean;
  busy?: boolean;
  className?: string;
}

/** Поле вопроса на листке: пилюля с курсивной подсказкой и круглой кнопкой «спросить». */
export function AskField({
  value,
  onChange,
  onSubmit,
  placeholder,
  label,
  maxLength,
  disabled,
  busy,
  className,
}: AskFieldProps) {
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!disabled && !busy) onSubmit();
  };
  return (
    <form
      onSubmit={submit}
      className={cx(
        'flex h-14 shrink-0 items-center gap-2 rounded-[28px] border-[1.5px] border-ink bg-field py-[5px] pr-[5px] pl-5',
        className,
      )}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        enterKeyHint="send"
        autoComplete="off"
        value={value}
        maxLength={maxLength}
        disabled={disabled || busy}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent font-serif text-[18px] text-ink outline-none"
      />
      <button
        type="submit"
        aria-label="Спросить"
        aria-busy={busy || undefined}
        disabled={disabled || busy}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-ink text-paper active:bg-press disabled:bg-off disabled:text-off-text"
      >
        {busy ? <span className="tracking-[0.2em]">···</span> : <Arrow dir="up" size={18} />}
      </button>
    </form>
  );
}
