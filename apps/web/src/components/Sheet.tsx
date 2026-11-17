import { AnimatePresence, m } from 'framer-motion';
import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../app/back';
import { cx } from '../lib/cx';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Подпись капсом над заголовком: «Покупка в Telegram Stars». */
  label?: ReactNode;
  /** Заголовок талона, он же имя диалога для скринридера. */
  title?: ReactNode;
  /** Пояснение под заголовком серым. */
  sub?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/**
 * Нижняя шторка: отрывной талон с фестончатым краем поверх затемнённого листка. Закрывается
 * тапом по фону, кнопкой «Назад» Telegram и Escape.
 */
export function Sheet({ open, onClose, label, title, sub, children, className }: SheetProps) {
  const titleId = useId();
  useBackHandler(open, onClose);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <m.div
            aria-hidden
            className="absolute inset-0 bg-[rgb(23_19_15/0.6)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <m.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            className="relative mx-auto flex max-h-[92dvh] w-full max-w-[480px] flex-col text-ink"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 340 }}
          >
            <div aria-hidden className="coupon-edge shrink-0" />
            <div
              className={cx(
                'leaf no-scrollbar flex min-h-0 flex-col overflow-y-auto px-5 pt-[18px]',
                className,
              )}
              style={{ paddingBottom: 'calc(var(--safe-bottom) + 14px)' }}
            >
              {label && <div className="label">{label}</div>}
              {title && (
                <h2 id={titleId} className="title mt-1">
                  {title}
                </h2>
              )}
              {sub && <p className="mt-1 text-[14px] leading-5 text-grey">{sub}</p>}
              {children}
            </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
