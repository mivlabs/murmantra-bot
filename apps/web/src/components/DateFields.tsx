import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { digitsOnly, parsePastedDate, type DateParts } from '../lib/birthDate';

export interface DateFieldsProps {
  value: DateParts;
  onChange: (v: DateParts) => void;
  /** id первого поля: на него ссылается label. */
  id: string;
  invalid?: boolean;
  describedBy?: string;
}

type Part = keyof DateParts;
const ORDER: readonly Part[] = ['day', 'month', 'year'];
const MAX: Record<Part, number> = { day: 2, month: 2, year: 4 };
const PLACEHOLDER: Record<Part, string> = { day: 'ДД', month: 'ММ', year: 'ГГГГ' };
const LABEL: Record<Part, string> = { day: 'День', month: 'Месяц', year: 'Год' };
const AUTOCOMPLETE: Record<Part, string> = {
  day: 'bday-day',
  month: 'bday-month',
  year: 'bday-year',
};

/**
 * Дата рождения тремя полями ДД · ММ · ГГГГ с цифровой клавиатурой. Нативный date picker на
 * Android открывается календарём с текущего месяца, и до 1990-х долистывать долго; три поля
 * одинаково работают в iOS и Android Telegram. Заполнила поле → фокус на следующее, Backspace
 * в пустом → на предыдущее, вставка целой даты раскладывается по полям.
 */
export function DateFields({ value, onChange, id, invalid, describedBy }: DateFieldsProps) {
  const refs = useRef<Record<Part, HTMLInputElement | null>>({
    day: null,
    month: null,
    year: null,
  });

  const focus = (part: Part | undefined) => part && refs.current[part]?.focus();
  const next = (part: Part) => ORDER[ORDER.indexOf(part) + 1];
  const prev = (part: Part) => ORDER[ORDER.indexOf(part) - 1];

  const set = (part: Part, raw: string) => {
    const v = digitsOnly(raw, MAX[part]);
    onChange({ ...value, [part]: v });
    // День «4»…«9» и месяц «2»…«9» однозначны уже с одной цифры.
    const done =
      v.length === MAX[part] ||
      (part === 'day' && v.length === 1 && Number(v) > 3) ||
      (part === 'month' && v.length === 1 && Number(v) > 1);
    if (done && part !== 'year') focus(next(part));
  };

  const onKeyDown = (part: Part) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !value[part]) focus(prev(part));
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const parsed = parsePastedDate(e.clipboardData.getData('text'));
    if (!parsed) return;
    e.preventDefault();
    onChange(parsed);
    focus('year');
  };

  // Однозначная цифра дня или месяца без ведущего нуля: дописываем ноль, когда поле теряет фокус.
  const onBlur = (part: Part) => () => {
    if (part !== 'year' && value[part].length === 1 && value[part] !== '0') {
      onChange({ ...value, [part]: `0${value[part]}` });
    }
  };

  return (
    <div role="group" className="grid grid-cols-[1fr_1fr_1.6fr] gap-2">
      {ORDER.map((part, i) => (
        <input
          key={part}
          ref={(el) => {
            refs.current[part] = el;
          }}
          id={i === 0 ? id : `${id}-${part}`}
          className="field-input text-center tracking-[0.06em]"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={AUTOCOMPLETE[part]}
          enterKeyHint={part === 'year' ? 'done' : 'next'}
          placeholder={PLACEHOLDER[part]}
          aria-label={LABEL[part]}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          maxLength={MAX[part]}
          value={value[part]}
          onChange={(e) => set(part, e.target.value)}
          onKeyDown={onKeyDown(part)}
          onPaste={onPaste}
          onBlur={onBlur(part)}
        />
      ))}
    </div>
  );
}
