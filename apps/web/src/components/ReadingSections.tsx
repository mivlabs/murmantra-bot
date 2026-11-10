import type { ReadingText } from '@ezokot/contracts';
import { sectionsFromOutput, splitStream, type StreamSections } from '../lib/portrait';
import { Card } from './Card';
import { StreamText } from './StreamText';

export interface ReadingSectionsProps {
  /** Готовый текст (после `done` или из сохранённого reading). Важнее стрима. */
  output: ReadingText | null | undefined;
  /** Сырой текст стрима с разметкой. */
  text: string;
  streaming: boolean;
  /** Подпись над основным текстом: «толкование», «энергия дня». */
  bodyLabel?: string;
  /** Показывать цитату (только когда текст готов). */
  showQuote?: boolean;
  /** Заголовок ответа. Хорар показывает вердикт сам, а `# заголовок` LLM из стрима не нужен. */
  showTitle?: boolean;
}

/** Текст ответа: заголовок и абзацы стримом, затем совет и цитата. */
export function ReadingSections({
  output,
  text,
  streaming,
  bodyLabel = 'толкование',
  showQuote = true,
  showTitle = true,
}: ReadingSectionsProps) {
  const s: StreamSections | null = output
    ? sectionsFromOutput(output)
    : text
      ? splitStream(text)
      : null;
  const live = streaming && !output;
  return (
    <>
      <Card label={bodyLabel} aria-busy={live}>
        {showTitle && s?.title && (
          <h2 className="mb-2 text-[24px] leading-[1.05] text-ink">{s.title}</h2>
        )}
        {s?.body ? (
          <StreamText text={s.body} streaming={live && s.section === 'body'} />
        ) : (
          <p className="typing-caret m-0 text-ink-soft">{live ? 'вчитываемся в карту' : ''}</p>
        )}
      </Card>
      {s?.advice && (
        <Card label="совет">
          <p className={live && s.section === 'advice' ? 'typing-caret m-0' : 'm-0'}>{s.advice}</p>
        </Card>
      )}
      {showQuote && output && s?.quote && (
        <blockquote className="title-on-art m-0 px-2 py-1 text-center font-display text-[24px] leading-[1.1] font-bold italic">
          «{s.quote}»
        </blockquote>
      )}
    </>
  );
}
