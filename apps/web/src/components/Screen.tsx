import { useEffect, type ReactNode } from 'react';
import { applyChrome } from '../app/telegram';
import { cx } from '../lib/cx';
import type { Veil } from '../styles/theme';

export const BACKGROUNDS = {
  /** Пейзаж без кота (решение 04.11): небо, аура, лотос, трава. */
  landscape: '/assets/backgrounds/landscape.webp',
  /** Арт маскота целиком (фон v6, запасной). */
  mascot: '/assets/mascot/mascot.webp',
} as const;
export type ScreenBackground = keyof typeof BACKGROUNDS | 'none';

const VEILS: Record<Veil, string> = {
  // Как .bg-veil концепта: верх чистый, к низу лёгкая синева.
  none: 'linear-gradient(180deg, #24324600 0%, #24324600 30%, #2432461f 70%, #24324633 100%)',
  // Экраны с текстом (как .phone.dim): синяя вуаль 50–70 % для читаемости.
  dim: 'linear-gradient(180deg, #24324699, #243246b3 50%, #24324680)',
};

export interface ScreenProps {
  children: ReactNode;
  background?: ScreenBackground;
  /** По умолчанию `none`. `dim` ставим явно только на экранах результата (длинный текст). */
  veil?: Veil;
  /** Без внутренних отступов (обложка во всю ширину). */
  bleed?: boolean;
  className?: string;
}

/**
 * Экран приложения: арт фоном во весь экран, вуаль, зерно, прокрутка контента и отступы
 * под safe area Telegram. Красит шапку и низ Telegram под свою вуаль.
 */
export function Screen({
  children,
  background = 'landscape',
  veil = 'none',
  bleed = false,
  className,
}: ScreenProps) {
  useEffect(() => applyChrome(veil), [veil]);

  return (
    <div className="relative isolate h-full min-h-dvh w-full overflow-hidden bg-paper">
      {background !== 'none' && (
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-cover bg-top"
          style={{ backgroundImage: `url(${BACKGROUNDS[background]})` }}
        />
      )}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 transition-[background] duration-500"
        style={{ background: VEILS[veil] }}
      />
      <main
        className={cx(
          'no-scrollbar absolute inset-0 mx-auto flex max-w-[480px] flex-col gap-3.5 overflow-y-auto',
          !bleed && 'px-[18px]',
          className,
        )}
        style={{
          paddingTop: bleed ? 0 : 'calc(var(--safe-top) + var(--content-top) + 20px)',
          paddingBottom: 'calc(var(--safe-bottom) + var(--content-bottom) + 20px)',
        }}
      >
        {children}
      </main>
      <div aria-hidden className="grain absolute inset-0 z-40" />
    </div>
  );
}
