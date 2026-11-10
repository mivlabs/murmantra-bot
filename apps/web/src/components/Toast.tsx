import { AnimatePresence, m } from 'framer-motion';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { haptic } from '../app/telegram';
import { cx } from '../lib/cx';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
}

interface ToastApi {
  show: (text: string, tone?: ToastTone, ms?: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const icons: Record<ToastTone, string> = { info: '✦', success: '☾', error: '!' };

/** Всплывашки сверху экрана, под шапкой Telegram. Одна за раз, новая вытесняет старую. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);

  const show = useCallback((text: string, tone: ToastTone = 'info', ms = 3000) => {
    if (tone === 'error') haptic.error();
    else if (tone === 'success') haptic.success();
    clearTimeout(timer.current);
    setItem({ id: ++seq.current, text, tone });
    timer.current = setTimeout(() => setItem(null), ms);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-4"
        style={{ paddingTop: 'calc(var(--safe-top) + var(--content-top) + 12px)' }}
        aria-live="assertive"
      >
        <AnimatePresence>
          {item && (
            <m.div
              key={item.id}
              role={item.tone === 'error' ? 'alert' : 'status'}
              className={cx(
                'pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-full border bg-[#FAF5EAF2] py-2.5 pr-4 pl-3 text-sm font-semibold text-ink shadow-[0_10px_30px_-12px_#1E2A3A99] backdrop-blur-[8px]',
                item.tone === 'error' ? 'border-rose-deep' : 'border-line',
              )}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              onClick={() => setItem(null)}
            >
              <span
                aria-hidden
                className={cx(
                  'grid size-6 shrink-0 place-items-center rounded-full border font-display text-base italic',
                  item.tone === 'error'
                    ? 'border-rose-deep text-rose-text'
                    : 'border-gold text-gold-text',
                )}
              >
                {icons[item.tone]}
              </span>
              {item.text}
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast вне ToastProvider');
  return ctx;
}
