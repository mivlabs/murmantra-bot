import { AnimatePresence, m, type PanInfo } from 'framer-motion';
import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../app/back';
import { cx } from '../lib/cx';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Заголовок шторки (Cormorant Italic), он же имя диалога для скринридера. */
  title?: ReactNode;
  /** Подпись капсом над заголовком: «покупка в telegram stars». */
  caption?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/**
 * Нижняя шторка. Закрывается тапом по фону, свайпом вниз, кнопкой «Назад» Telegram и Escape.
 */
export function Sheet({ open, onClose, title, caption, children, className }: SheetProps) {
  const titleId = useId();
  useBackHandler(open, onClose);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 600) onClose();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <m.div
            aria-hidden
            className="absolute inset-0 bg-[#3A2F3DCC]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <m.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            className={cx(
              'relative mx-auto flex w-full max-w-[480px] flex-col gap-3 rounded-t-[26px] border-t border-line bg-paper-2 px-[18px] pt-4 text-ink',
              className,
            )}
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 22px)' }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={onDragEnd}
          >
            <div aria-hidden className="mx-auto h-[5px] w-11 rounded-full bg-[#3A2F3D33]" />
            {caption && <div className="caps text-center text-ink-soft">{caption}</div>}
            {title && (
              <h2 id={titleId} className="text-center text-[26px] text-ink">
                {title}
              </h2>
            )}
            {children}
          </m.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
