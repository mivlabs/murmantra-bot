import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';
import { Spark, Stamp, type StampName } from './marks';

/** Подпись капсом серыми чернилами: «толкование», «прейскурант». */
export function Label({ children, className, ...rest }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div className={cx('label', className)} {...rest}>
      {children}
    </div>
  );
}

export interface InsetProps extends ComponentPropsWithoutRef<'section'> {
  label?: ReactNode;
  /** voice: курсив 20/26 (совет); plain: обычный текст расклада. */
  tone?: 'voice' | 'plain';
}

/** Врезка: рамка в один пиксель на светлом поле. Совет, пояснение, сообщение об ошибке. */
export function Inset({ label, tone = 'plain', className, children, ...rest }: InsetProps) {
  return (
    <section
      className={cx('shrink-0 border border-ink bg-field px-4 pt-[13px] pb-[15px]', className)}
      {...rest}
    >
      {label && <Label>{label}</Label>}
      <div
        className={cx(
          label ? 'mt-[5px]' : null,
          tone === 'voice'
            ? 'font-serif text-[20px] leading-[26px] italic'
            : 'reading flex flex-col gap-2.5',
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** Раздел листка: подпись над тонкой линейкой и строки под ней («Прейскурант», «Вопросы дня»). */
export function ListSection({
  title,
  children,
  className,
  ...rest
}: { title: ReactNode } & ComponentPropsWithoutRef<'section'>) {
  return (
    <section className={cx('shrink-0', className)} {...rest}>
      <h2 className="label border-b border-ink pb-1.5">{title}</h2>
      {children}
    </section>
  );
}

export interface PriceRowProps {
  /** Штамп раздела слева. */
  stamp?: StampName;
  title: ReactNode;
  /** Справа после отточия: цена, ярлык или слово курсивом. */
  value?: ReactNode;
  onClick?: () => void;
  /** Идёт действие: справа точки, повторный тап не проходит. */
  busy?: boolean;
  /** Имя для скринридера, если видимого текста мало. */
  ariaLabel?: string;
}

/** Строка прейскуранта: штамп, название, отточие, цена. Вся строка нажимается. */
export function PriceRow({ stamp, title, value, onClick, busy = false, ariaLabel }: PriceRowProps) {
  const body = (
    <>
      {stamp && <Stamp name={stamp} />}
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="min-w-0 truncate font-serif text-[19px] leading-6">{title}</span>
        <span aria-hidden className="leader" />
        {busy ? (
          <span className="tracking-[0.3em]" aria-label="Загрузка">
            ···
          </span>
        ) : (
          value
        )}
      </span>
    </>
  );
  const cls = 'flex h-[46px] w-full items-center gap-3 text-left text-ink';
  if (!onClick) return <div className={cls}>{body}</div>;
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      aria-label={ariaLabel}
      className={cx(cls, 'cursor-pointer border-0 bg-transparent p-0 active:opacity-60')}
      onClick={() => {
        if (busy) return;
        haptic.tap();
        onClick();
      }}
    >
      {body}
    </button>
  );
}

/** Слово курсивом справа в строке: «Умеренность», «скорее да». */
export function RowValue({ children }: { children: ReactNode }) {
  return (
    <span className="font-serif text-[16px] leading-5 whitespace-nowrap italic">{children}</span>
  );
}

/** Закрывающая фраза с искрой. */
export function Quote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <blockquote
      className={cx('m-0 flex shrink-0 flex-col items-center gap-2 text-center', className)}
    >
      <Spark />
      <p className="max-w-[310px] font-serif text-[19px] leading-[25px] italic">{children}</p>
    </blockquote>
  );
}

/** Сообщение на весь экран: заголовок, пояснение во врезке, кнопки. Ошибки и пустые состояния. */
export function Notice({
  title,
  label,
  children,
  actions,
  alert = false,
}: {
  title?: ReactNode;
  label?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  /** true: это ошибка, скринридер зачитает сразу. */
  alert?: boolean;
}) {
  return (
    <div
      role={alert ? 'alert' : undefined}
      className="flex flex-1 flex-col justify-center gap-4 py-6"
    >
      {title && <h1 className="title">{title}</h1>}
      <Inset label={label}>{children}</Inset>
      {actions && <div className="flex flex-col gap-2.5">{actions}</div>}
    </div>
  );
}
