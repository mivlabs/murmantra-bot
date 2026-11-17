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

/** Сообщения сверху экрана: полоска бумаги в рамке. Одно за раз, новое вытесняет старое. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);

  const show = useCallback((text: string, tone: ToastTone = 'info', ms = 3200) => {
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
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-5"
        style={{ paddingTop: 'calc(var(--safe-top) + var(--content-top) + 10px)' }}
        aria-live="assertive"
      >
        <AnimatePresence>
          {item && (
            <m.div
              key={item.id}
              role={item.tone === 'error' ? 'alert' : 'status'}
              className={cx(
                'pointer-events-auto w-full max-w-[440px] border bg-field px-4 py-3 font-serif text-[16px] leading-[21px] text-ink italic shadow-[0_6px_18px_rgb(23_19_15/0.18)]',
                item.tone === 'error' ? 'border-red' : 'border-ink',
              )}
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              onClick={() => setItem(null)}
            >
              {item.tone === 'error' && (
                <span className="label mb-0.5 block text-red-text!">не получилось</span>
              )}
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
