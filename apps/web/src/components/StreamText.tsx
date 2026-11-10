import { useEffect, useRef } from 'react';
import { cx } from '../lib/cx';

export interface StreamTextProps {
  /** Накопленный текст. Растёт по мере стрима. */
  text: string;
  /** Пока true, в конце мигает курсор. */
  streaming?: boolean;
  className?: string;
}

/**
 * Текст, проявляющийся по мере стрима: каждый новый кусок мягко проступает (opacity + blur),
 * абзацы по пустой строке. Если текст стал короче (переподключение), просто перерисовываем.
 *
 * Доступность: анимированный текст скрыт от скринридера, иначе он зачитывал бы каждую дельту.
 * Для скринридера рядом невидимая live-область, в которую текст попадает только целиком, когда
 * стрим закончился.
 */
export function StreamText({ text, streaming = false, className }: StreamTextProps) {
  // Длина текста на прошлом коммите: всё, что дальше, новое и проявляется анимацией.
  const committed = useRef(0);
  const prev = committed.current <= text.length ? committed.current : 0;
  useEffect(() => {
    committed.current = text.length;
  });

  const paragraphs = splitParagraphs(text);
  let offset = 0;
  return (
    <div className={className}>
      <div aria-live="polite" className="sr-only">
        {!streaming && paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <div aria-hidden className="flex flex-col gap-2.5">
        {paragraphs.map((p, i) => {
          const start = offset;
          offset += p.length + 2;
          const cut = Math.max(0, Math.min(p.length, prev - start));
          const last = i === paragraphs.length - 1;
          return (
            <p key={i} className={cx('m-0 leading-[1.55]', last && streaming && 'typing-caret')}>
              {p.slice(0, cut)}
              {cut < p.length && (
                <span key={text.length} className="animate-[stream-in_0.5s_ease-out]">
                  {p.slice(cut)}
                </span>
              )}
            </p>
          );
        })}
        {paragraphs.length === 0 && streaming && <p className="typing-caret m-0" />}
      </div>
    </div>
  );
}

/** Абзацы по пустой строке. Длины частей + 2 совпадают с позициями в исходном тексте при `\n\n`. */
export function splitParagraphs(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r\n/g, '\n').split('\n\n');
}
