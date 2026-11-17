import { Fragment, useRef, type ClipboardEvent, type FocusEvent, type KeyboardEvent } from 'react';
import { cx } from '../lib/cx';
import { digitsOnly, parsePastedDate, type DateParts } from '../lib/birthDate';

export interface DateFieldsProps {
  value: DateParts;
  onChange: (v: DateParts) => void;
  /** id первого поля: на него ссылается label. */
  id: string;
  /** id подписи «дата рождения»: группа полей ссылается на неё через `aria-labelledby`. */
  labelledBy?: string;
  invalid?: boolean;
  /** id подсказки или, при ошибке, элемента с текстом ошибки. */
  describedBy?: string;
}

type Part = keyof DateParts;
const ORDER: readonly Part[] = ['day', 'month', 'year'];
const MAX: Record<Part, number> = { day: 2, month: 2, year: 4 };
const PLACEHOLDER: Record<Part, string> = { day: '14', month: '03', year: '2001' };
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
export function DateFields({
  value,
  onChange,
  id,
  labelledBy,
  invalid,
  describedBy,
}: DateFieldsProps) {
  // Последнее отданное значение. Переход фокуса вызывает blur предыдущего поля синхронно,
  // до перерисовки, и `value` из пропсов там ещё старый: дополнение нулём затёрло бы ввод.
  const latest = useRef(value);
  latest.current = value;
  const emit = (v: DateParts) => {
    latest.current = v;
    onChange(v);
  };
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
    emit({ ...latest.current, [part]: v });
    // День «4»…«9» и месяц «2»…«9» однозначны уже с одной цифры.
    const done =
      v.length === MAX[part] ||
      (part === 'day' && v.length === 1 && Number(v) > 3) ||
      (part === 'month' && v.length === 1 && Number(v) > 1);
    if (done && part !== 'year') focus(next(part));
  };

  const onKeyDown = (part: Part) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !e.currentTarget.value) focus(prev(part));
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const parsed = parsePastedDate(e.clipboardData.getData('text'));
    if (!parsed) return;
    e.preventDefault();
    emit(parsed);
    focus('year');
  };

  // Однозначная цифра дня или месяца без ведущего нуля: дописываем ноль, когда поле теряет фокус.
  const onBlur = (part: Part) => (e: FocusEvent<HTMLInputElement>) => {
    const v = digitsOnly(e.currentTarget.value, MAX[part]);
    if (part !== 'year' && v.length === 1 && v !== '0') {
      emit({ ...latest.current, [part]: `0${v}` });
    }
  };

  return (
    <div role="group" aria-labelledby={labelledBy}>
      <div className="flex items-end gap-2">
        {ORDER.map((part, i) => (
          <Fragment key={part}>
            {i > 0 && (
              <span aria-hidden className="pb-2 font-serif text-[32px] leading-9 font-bold">
                .
              </span>
            )}
            <input
              ref={(el) => {
                refs.current[part] = el;
              }}
              id={i === 0 ? id : `${id}-${part}`}
              className={cx(
                'block h-[54px] rounded-none border-0 border-b-[1.5px] bg-transparent p-0 text-center font-serif text-[40px] font-bold text-ink outline-none placeholder:font-normal placeholder:not-italic placeholder:opacity-35',
                invalid ? 'border-red' : 'border-ink',
                part === 'year' ? 'w-[104px]' : 'w-14',
              )}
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
          </Fragment>
        ))}
      </div>
      <div aria-hidden className="note mt-[5px] flex gap-2">
        <span className="w-14 text-center">день</span>
        <span className="w-[9px]" />
        <span className="w-14 text-center">месяц</span>
        <span className="w-[9px]" />
        <span className="w-[104px] text-center">год</span>
      </div>
    </div>
  );
}
