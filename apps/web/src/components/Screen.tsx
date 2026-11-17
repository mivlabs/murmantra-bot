import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { applyChrome } from '../app/telegram';
import { cx } from '../lib/cx';
import { Arrow } from './marks';

export interface ScreenProps {
  children: ReactNode;
  /**
   * Верх экрана. `bar` (по умолчанию): «← К листку» и подпись справа, под ними двойная линейка.
   * `perforation`: перфорация отрывного листка (главная). `none`: ничего (загрузка, ошибки входа).
   */
  top?: 'bar' | 'perforation' | 'none';
  /** Подпись справа в верхней полосе: «Оборот · 17 ноября», «Настройки». */
  where?: ReactNode;
  /** Куда ведёт ссылка слева и как она подписана. */
  back?: { to: string; label: string };
  /** Нижняя навигация между линейками (`NavBottom`). Прижата к низу экрана. */
  footer?: ReactNode;
  className?: string;
}

const HOME = { to: '/', label: 'К листку' };

/**
 * Экран приложения: лист бумаги с зерном во весь экран, прокрутка контента и отступы под
 * safe area Telegram. Красит шапку и низ Telegram в бумагу.
 */
export function Screen({
  children,
  top = 'bar',
  where,
  back = HOME,
  footer,
  className,
}: ScreenProps) {
  useEffect(() => applyChrome(), []);

  return (
    <div className="leaf relative isolate h-full min-h-dvh w-full overflow-hidden text-ink">
      <main
        className="no-scrollbar absolute inset-0 overflow-y-auto"
        style={{
          paddingTop: 'calc(var(--safe-top) + var(--content-top))',
          paddingBottom: 'calc(var(--safe-bottom) + var(--content-bottom))',
        }}
      >
        <div className="mx-auto flex min-h-full max-w-[480px] flex-col px-5 pb-3">
          {top === 'perforation' && <div aria-hidden className="perforation -mx-5" />}
          {top === 'bar' && (
            <>
              <header className="flex h-[52px] shrink-0 items-center justify-between gap-3">
                <Link
                  to={back.to}
                  className="nav-text inline-flex h-11 items-center gap-2 no-underline"
                >
                  <Arrow dir="left" />
                  {back.label}
                </Link>
                {where && <span className="nav-text truncate text-grey">{where}</span>}
              </header>
              <div aria-hidden className="rule2" />
            </>
          )}
          <div className={cx('flex flex-1 flex-col', className)}>{children}</div>
          {footer}
        </div>
      </main>
    </div>
  );
}

export interface NavItem {
  label: string;
  to?: string;
  onClick?: () => void;
}

/** Нижняя навигация листка: ссылки капсом между линейками (2 или 3 пункта). */
export function NavBottom({ items }: { items: readonly NavItem[] }) {
  return (
    <nav className="mt-auto shrink-0 pt-4">
      <div aria-hidden className="rule2-rev" />
      <div
        className="grid items-center"
        style={{
          gridTemplateColumns: items.length === 3 ? '1fr 1.5fr 1fr' : `repeat(${items.length}, 1fr)`,
        }}
      >
        {items.map((it, i) => {
          const cls = cx(
            'nav-text flex h-11 cursor-pointer items-center border-0 bg-transparent p-0 no-underline',
            i === 0 ? 'justify-start' : i === items.length - 1 ? 'justify-end' : 'justify-center',
          );
          return it.to ? (
            <Link key={it.label} to={it.to} className={cls}>
              {it.label}
            </Link>
          ) : (
            <button key={it.label} type="button" className={cls} onClick={it.onClick}>
              {it.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
