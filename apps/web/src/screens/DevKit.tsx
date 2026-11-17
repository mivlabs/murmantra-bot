import { MAJORS_DECK } from '@ezokot/core/browser';
import { useState } from 'react';
import { AskField } from '../components/AskField';
import { Inset, Label, ListSection, PriceRow, Quote, RowValue } from '../components/Blocks';
import { Button } from '../components/Button';
import { CardArt } from '../components/CardArt';
import { Loading } from '../components/Loading';
import { MoonIcon, Price, Stamp, SunIcon, Tag, type StampName } from '../components/marks';
import { Option } from '../components/Option';
import { NavBottom, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';

const SWATCHES = ['paper', 'field', 'ink', 'grey', 'blue', 'red', 'hair-strong'] as const;
const STAMPS: readonly StampName[] = [
  'yesno',
  'cards',
  'stars',
  'pair',
  'matrix',
  'portrait',
  'week',
  'year',
];

/** Витрина дизайн-системы «Отрывной календарь». Только в dev (`/dev/kit` не попадает в сборку). */
export default function DevKit() {
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const [picked, setPicked] = useState(0);
  const [text, setText] = useState('');
  return (
    <Screen
      where="dev · /dev/kit"
      footer={
        <NavBottom items={[{ label: 'История' }, { label: 'Подарок' }, { label: 'Настройки' }]} />
      }
    >
      <header className="mt-4">
        <Label>Дизайн-система</Label>
        <h1 className="title mt-1">Отрывной календарь</h1>
      </header>

      <ListSection title="Палитра" className="mt-5">
        <div className="mt-3 flex flex-wrap gap-3">
          {SWATCHES.map((c) => (
            <div key={c} className="flex flex-col items-center gap-1">
              <div
                className="size-11 border border-ink"
                style={{ background: `var(--color-${c})` }}
              />
              <span className="note">{c}</span>
            </div>
          ))}
        </div>
      </ListSection>

      <ListSection title="Текст" className="mt-5">
        <p className="title mt-3">Заголовок экрана</p>
        <p className="question mt-2">«Вопрос курсивом»</p>
        <p className="heading mt-2">Заголовок ответа</p>
        <p className="reading mt-2">Текст расклада: ровный, читается с телефона без усилий.</p>
        <p className="voice mt-2">Голос календаря курсивом.</p>
        <p className="note mt-2">Мелкое примечание серым.</p>
      </ListSection>

      <ListSection title="Кнопки" className="mt-5">
        <div className="mt-3 flex flex-col gap-2.5">
          <Button price={25}>Разложить</Button>
          <Button price="из запаса">Разложить</Button>
          <Button loading>Загрузка</Button>
          <Button variant="secondary" onClick={() => setSheet(true)}>
            Открыть талон
          </Button>
          <Button variant="text" onClick={() => toast.show('Оплачено. Покупка лежит в запасе.')}>
            Показать сообщение
          </Button>
          <AskField
            value={text}
            onChange={setText}
            onSubmit={() => toast.show(text || 'Пусто', 'error')}
            placeholder="О чём хочешь спросить?"
            label="Вопрос"
          />
        </div>
      </ListSection>

      <ListSection title="Строки и ярлыки" className="mt-5">
        {STAMPS.map((s, i) => (
          <PriceRow
            key={s}
            stamp={s}
            title={s}
            value={
              i % 3 === 0 ? (
                <Price stars={25 + i * 10} />
              ) : i % 3 === 1 ? (
                <Tag>1 бесплатно</Tag>
              ) : (
                <RowValue>скорее да</RowValue>
              )
            }
          />
        ))}
        <div className="mt-2 flex items-center gap-3">
          <Tag tone="blue">выгоднее на 26 звёзд</Tag>
          <MoonIcon elongation={70} />
          <MoonIcon elongation={180} />
          <MoonIcon elongation={300} />
          <SunIcon />
          <Stamp name="stars" size={34} />
        </div>
      </ListSection>

      <Inset label="Совет" tone="voice" className="mt-5">
        <p>Не торопи события: ответ уже в пути.</p>
      </Inset>
      <Quote className="mt-5">«Листок оторван, день начался»</Quote>
      <div className="mt-5 flex justify-center">
        <Loading label="тасуем колоду" />
      </div>

      <ListSection title="Колода" className="mt-5 pb-3">
        <div className="mt-3 grid grid-cols-4 gap-2">
          <CardArt cardId="back" />
          {MAJORS_DECK.map((c, i) => (
            <CardArt key={c.id} cardId={c.id} reversed={i % 7 === 3} />
          ))}
        </div>
      </ListSection>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        label="Покупка в Telegram Stars"
        title="Три карты"
      >
        <div role="radiogroup" className="mt-4 flex flex-col gap-2">
          {['1 расклад', '3 расклада', '5 раскладов'].map((t, i) => (
            <Option
              key={t}
              title={t}
              sub="звёзд за расклад"
              right={<Price stars={[25, 50, 99][i] ?? 0} size={18} />}
              selected={picked === i}
              onSelect={() => setPicked(i)}
            />
          ))}
        </div>
        <Button className="mt-4" price={[25, 50, 99][picked] ?? 0} onClick={() => setSheet(false)}>
          Оплатить
        </Button>
      </Sheet>
    </Screen>
  );
}
