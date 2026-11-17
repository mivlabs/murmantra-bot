import type { ReadingText } from '@ezokot/contracts';
import { Inset } from '../../components/Blocks';
import { Button } from '../../components/Button';
import { CRISIS_PHONE } from './flow';

export interface SafetyRefusalProps {
  message: string;
  refusal: ReadingText | null;
  crisis: boolean;
  /** Кнопка «Другой вопрос»; при кризисе её нет. */
  onAgain?: () => void;
  onHome?: () => void;
}

/**
 * Отказ по safety (docs/business-processes.md 2.9). Текст отказа пишет сервер. Кризис: тёплый
 * текст и телефон доверия, без кнопок покупки и без «спроси ещё».
 */
export function SafetyRefusal({ message, refusal, crisis, onAgain, onHome }: SafetyRefusalProps) {
  return (
    <div role="alert" className="mt-4 flex flex-1 flex-col gap-3.5">
      <Inset label={crisis ? 'ты не одна и не один' : 'тут остановимся'}>
        {refusal ? (
          <>
            {refusal.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            {refusal.advice && <p className="italic">{refusal.advice}</p>}
          </>
        ) : (
          <p>{message}</p>
        )}
      </Inset>
      {crisis && (
        <Inset label="телефон доверия">
          <a
            href={`tel:${CRISIS_PHONE.replace(/-/g, '')}`}
            className="block font-serif text-[34px] leading-10 font-bold text-ink no-underline"
          >
            {CRISIS_PHONE}
          </a>
          <p className="small">Звонок бесплатный по России. Там выслушают и помогут.</p>
        </Inset>
      )}
      <div className="mt-auto flex flex-col gap-2.5 pt-4">
        {!crisis && onAgain && <Button onClick={onAgain}>Другой вопрос</Button>}
        {onHome && (
          <Button variant="secondary" onClick={onHome}>
            К листку
          </Button>
        )}
      </div>
    </div>
  );
}
