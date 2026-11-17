import type { ReadingText } from '@ezokot/contracts';
import { sectionsFromOutput, splitStream, type StreamSections } from '../lib/portrait';
import { S } from '../lib/text';
import { Inset, Label, Quote } from './Blocks';
import { StreamText } from './StreamText';

export interface ReadingSectionsProps {
  /** Готовый текст (после `done` или из сохранённого reading). Важнее стрима. */
  output: ReadingText | null | undefined;
  /** Сырой текст стрима с разметкой. */
  text: string;
  streaming: boolean;
  /** Подпись над основным текстом: «Толкование», «О чём этот день». */
  bodyLabel?: string;
  /** Что написать, пока первых слов нет. */
  waitingLabel?: string;
  /** Показывать цитату (только когда текст готов). */
  showQuote?: boolean;
  /** Заголовок ответа. Хорар показывает вердикт сам, а `# заголовок` LLM из стрима не нужен. */
  showTitle?: boolean;
}

/** Текст ответа: заголовок и абзацы стримом, затем совет во врезке и цитата с искрой. */
export function ReadingSections({
  output,
  text,
  streaming,
  bodyLabel = S.reading.label_interpretation,
  waitingLabel = S.reading.generating,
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
      <section className="mt-[18px] shrink-0 border-t border-ink pt-3.5" aria-busy={live}>
        <Label>{bodyLabel}</Label>
        {showTitle && s?.title && <h2 className="heading mt-1.5">{s.title}</h2>}
        {s?.body ? (
          <StreamText
            className={showTitle && s.title ? 'mt-3' : 'mt-2'}
            text={s.body}
            streaming={live && s.section === 'body'}
          />
        ) : (
          <p className="voice typing-caret mt-2 text-grey">{live ? waitingLabel : ''}</p>
        )}
      </section>
      {s?.advice && (
        <Inset label={S.reading.label_advice} tone="voice" className="mt-5">
          <p className={live && s.section === 'advice' ? 'typing-caret' : undefined}>{s.advice}</p>
        </Inset>
      )}
      {showQuote && output && s?.quote && <Quote className="mt-[22px]">«{s.quote}»</Quote>}
    </>
  );
}
