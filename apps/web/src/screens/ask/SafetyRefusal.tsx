import type { ReadingText } from '@ezokot/contracts';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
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
    <div role="alert" className="flex flex-1 flex-col gap-3.5">
      <Card label={crisis ? 'ты не одна' : 'тут остановимся'}>
        {refusal ? (
          <div className="flex flex-col gap-2.5">
            {refusal.paragraphs.map((p, i) => (
              <p key={i} className="m-0">
                {p}
              </p>
            ))}
            {refusal.advice && <p className="m-0 font-semibold">{refusal.advice}</p>}
          </div>
        ) : (
          <p className="m-0">{message}</p>
        )}
      </Card>
      {crisis && (
        <Card variant="solid" label="телефон доверия">
          <a
            href={`tel:${CRISIS_PHONE.replace(/-/g, '')}`}
            className="block font-display text-[34px] leading-none font-bold text-ink italic no-underline"
          >
            {CRISIS_PHONE}
          </a>
          <p className="m-0 mt-1.5 text-[13px] text-ink-soft">
            Звонок бесплатный по России. Там выслушают и помогут.
          </p>
        </Card>
      )}
      {!crisis && onAgain && <Button onClick={onAgain}>Другой вопрос</Button>}
      {onHome && (
        <Button variant="secondary" onClick={onHome}>
          На главную
        </Button>
      )}
    </div>
  );
}
