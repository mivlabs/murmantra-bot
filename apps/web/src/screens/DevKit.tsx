import { MAJORS_DECK } from '@ezokot/core/src/tarot/deck';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { haptic, isTelegram } from '../app/telegram';
import { Aura } from '../components/Aura';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { CardArt } from '../components/CardArt';
import { LoadingOrb } from '../components/LoadingOrb';
import { Mascot } from '../components/Mascot';
import { PriceTag } from '../components/PriceTag';
import { Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { StreamText } from '../components/StreamText';
import { useToast } from '../components/Toast';
import type { Veil } from '../styles/theme';

/** Витрина дизайн-системы. Только в dev (маршрут /dev/kit не попадает в продовую сборку). */
export default function DevKit() {
  const [veil, setVeil] = useState<Veil>('dim');
  return (
    <Screen veil={veil}>
      <header className="mb-1">
        <div className="caps caps-on-art">dev · /dev/kit</div>
        <h1 className="title-on-art mt-1 text-[44px]">дизайн-система</h1>
      </header>

      <div className="flex gap-2.5">
        <Button variant={veil === 'dim' ? 'primary' : 'secondary'} onClick={() => setVeil('dim')}>
          Вуаль
        </Button>
        <Button variant={veil === 'none' ? 'primary' : 'secondary'} onClick={() => setVeil('none')}>
          Без вуали
        </Button>
      </div>

      <Section title="палитра">
        <Card variant="solid">
          <div className="grid grid-cols-4 gap-2">
            {SWATCHES.map(([name, color]) => (
              <div key={name} className="flex flex-col items-center gap-1">
                <div
                  className="size-11 rounded-full border border-line"
                  style={{ background: `var(${color})` }}
                />
                <div className="font-mono text-[9.5px] tracking-[0.06em] text-ink-soft">{name}</div>
              </div>
            ))}
          </div>
        </Card>
      </Section>

      <Section title="шрифты">
        <Card>
          <div className="font-display text-[44px] leading-none font-bold italic">Звезда</div>
          <div className="font-display text-[30px] leading-none font-bold italic">твоя матрица</div>
          <p className="mt-2">
            Manrope: По дате рождения рассчитаем твою матрицу судьбы. Это бесплатно и займёт минуту.
          </p>
          <div className="caps mt-2 text-gold-text">ibm plex mono · подпись капсом</div>
        </Card>
      </Section>

      <Section title="карточки">
        <Card label="толкование">
          <p className="m-0">
            Сейчас у него в голове ты, но он присматривается. Не дави и дай ему сделать шаг.
          </p>
        </Card>
        <Card variant="solid" className="grid grid-cols-[52px_1fr] items-center gap-3">
          <span className="grid size-[52px] place-items-center rounded-full border border-line bg-[radial-gradient(circle,#D6A0AE33,#F3EDE300_70%)] text-xl text-gold">
            ♡
          </span>
          <span>
            <span className="block font-display text-[25px] leading-none font-bold italic">
              Совместимость
            </span>
            <span className="mt-0.5 block text-[13px] text-ink-soft">
              Две даты и разбор вашей пары
            </span>
          </span>
          <PriceTag stars={75} tone="rose" className="absolute top-[11px] right-[11px]" />
        </Card>
      </Section>

      <Section title="кнопки">
        <Button size="lg">Задать вопрос ✦</Button>
        <div className="flex gap-2.5">
          <Button variant="secondary">В сторис</Button>
          <Button>Дальше</Button>
        </div>
        <Button variant="premium" size="lg">
          Хорар · точный ответ
        </Button>
        <div className="flex gap-2.5">
          <Button disabled>Недоступно</Button>
          <Button variant="secondary" loading>
            Ждём
          </Button>
        </div>
      </Section>

      <Section title="цены">
        <Card variant="solid" className="flex flex-wrap items-center gap-2.5">
          <PriceTag stars={0} />
          <PriceTag stars={25} />
          <PriceTag stars={75} tone="rose" />
          <PriceTag stars={99} tone="lilac" />
          <span className="ml-auto">
            <PriceTag stars={25} size="inline" />
          </span>
        </Card>
      </Section>

      <Section title="аура и маскот">
        <div className="flex justify-center">
          <Aura size={260}>
            <Mascot variant="face" className="size-[150px] rounded-full" />
          </Aura>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Mascot
            variant="mascot"
            alt="Маскот целиком"
            className="aspect-[9/16] w-full rounded-2xl border border-gold"
          />
          <div className="flex flex-col gap-2.5">
            <Mascot
              variant="face"
              alt="Мордочка"
              className="aspect-square w-full rounded-2xl border border-gold"
            />
            <Mascot variant="no-such-file" className="aspect-square w-full" />
          </div>
        </div>
      </Section>

      <Section title="загрузка">
        <div className="flex justify-center py-2">
          <LoadingOrb label="тасуем колоду" />
        </div>
      </Section>

      <Section title="текст стрима">
        <StreamDemo />
      </Section>

      <Section title="карты">
        <div className="flex justify-center gap-2.5">
          {(['major-17-star', 'major-18-moon', 'major-19-sun'] as const).map((id, i) => (
            <div key={id} className="w-[30%]">
              <CardArt cardId={id} caption reversed={i === 1} />
              <div className="caps caps-on-art mt-2 text-center">
                {['было', 'сейчас', 'будет'][i]}
              </div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {MAJORS_DECK.map((c) => (
            <CardArt key={c.id} cardId={c.id} />
          ))}
        </div>
        <div className="caps caps-on-art text-center">плейсхолдеры, когда арта нет</div>
        <div className="grid grid-cols-3 gap-2.5">
          <CardArt cardId="major-00-fool" forcePlaceholder caption />
          <CardArt cardId="major-12-hanged-man" forcePlaceholder />
          <CardArt cardId="major-21-world" forcePlaceholder />
        </div>
      </Section>

      <Section title="шторка, тосты, вибро">
        <SheetDemo />
        <ToastDemo />
        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="secondary" onClick={() => haptic.heavy()}>
            Вибро: удар
          </Button>
          <Button variant="secondary" onClick={() => haptic.success()}>
            Вибро: успех
          </Button>
        </div>
        <div className="caps caps-on-art text-center text-[10.5px]">
          {isTelegram() ? 'внутри telegram' : 'вне telegram: вибро и кнопка назад не работают'}
        </div>
      </Section>
    </Screen>
  );
}

const SWATCHES: Array<[string, string]> = [
  ['paper', '--paper'],
  ['paper-2', '--paper-2'],
  ['ink', '--ink'],
  ['ink-soft', '--ink-soft'],
  ['gold', '--gold'],
  ['rose', '--rose'],
  ['lilac', '--lilac'],
  ['sky', '--sky'],
  ['grass', '--grass'],
  ['cream', '--cream'],
  ['veil', '--veil'],
  ['line', '--line'],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-3 flex flex-col gap-3">
      <h2 className="caps caps-on-art font-mono not-italic">{title}</h2>
      {children}
    </section>
  );
}

const SAMPLE =
  'В прошлом Звезда: ты умеешь ждать и верить, и он это заметил. Сейчас Луна: у него в голове ты, но он присматривается и сомневается.\n\n' +
  'Будет Солнце: не жди первого шага, сделай его сама, ответ будет тёплым. Скорее всего, напишет в ближайшие дни.';

function StreamDemo() {
  const [text, setText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => () => clearInterval(timer.current), []);

  const start = () => {
    clearInterval(timer.current);
    setText('');
    setStreaming(true);
    let i = 0;
    timer.current = setInterval(() => {
      i += 2 + Math.floor(Math.random() * 6);
      setText(SAMPLE.slice(0, i));
      if (i >= SAMPLE.length) {
        clearInterval(timer.current);
        setStreaming(false);
      }
    }, 70);
  };

  return (
    <>
      <Card label="толкование" className="min-h-[120px]">
        <StreamText text={text} streaming={streaming} />
      </Card>
      <Button variant="secondary" onClick={start}>
        {streaming ? 'Заново' : 'Запустить стрим'}
      </Button>
    </>
  );
}

function SheetDemo() {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Открыть шторку</Button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        caption="покупка в telegram stars"
        title="Расклад «три карты»"
      >
        <div className="text-center font-display text-[52px] leading-none font-bold text-gold italic">
          25 ★
        </div>
        <Button
          onClick={() => {
            setOpen(false);
            toast.show('Оплачено, раскладываем карты', 'success');
          }}
        >
          Оплатить
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Не сейчас
        </Button>
        <p className="m-0 text-center text-xs text-ink-soft">
          В приложении здесь откроется нативное окно оплаты Telegram.
        </p>
      </Sheet>
    </>
  );
}

function ToastDemo() {
  const toast = useToast();
  return (
    <div className="grid grid-cols-3 gap-2.5">
      <Button variant="secondary" onClick={() => toast.show('Сохранили')}>
        Инфо
      </Button>
      <Button variant="secondary" onClick={() => toast.show('Готово, карта ждёт', 'success')}>
        Успех
      </Button>
      <Button
        variant="secondary"
        onClick={() => toast.show('Нет связи, проверь интернет', 'error')}
      >
        Ошибка
      </Button>
    </div>
  );
}
