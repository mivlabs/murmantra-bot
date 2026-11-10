import { useState } from 'react';
import { cx } from '../lib/cx';

/**
 * Варианты маскота = файлы `public/assets/mascot/<variant>.webp`. Новый вариант: положить файл,
 * код менять не нужно (тип открыт для любой строки).
 */
export type MascotVariant = 'mascot' | 'face' | (string & {});

export function mascotSrc(variant: MascotVariant): string {
  return `/assets/mascot/${variant}.webp`;
}

export interface MascotProps {
  variant?: MascotVariant;
  /** Пусто → декоративная картинка (aria-hidden). */
  alt?: string;
  className?: string;
}

/** Арт кота. Нет файла → мягкий ореол вместо картинки, без сломанной иконки. */
export function Mascot({ variant = 'mascot', alt = '', className }: MascotProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        aria-hidden
        className={cx('rounded-full', className)}
        style={{
          background: 'radial-gradient(circle, #F6D9DF 0%, #D6A0AE55 50%, transparent 70%)',
        }}
      />
    );
  }
  return (
    <img
      src={mascotSrc(variant)}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={cx('block object-cover select-none', className)}
    />
  );
}
