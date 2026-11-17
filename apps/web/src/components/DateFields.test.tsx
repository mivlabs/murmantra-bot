// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DateParts } from '../lib/birthDate';
import { DateFields } from './DateFields';

const EMPTY: DateParts = { day: '', month: '', year: '' };

function Harness({ onValue }: { onValue?: (v: DateParts) => void }) {
  const [v, setV] = useState<DateParts>(EMPTY);
  return (
    <>
      <span id="lbl">дата рождения</span>
      <DateFields
        id="d"
        labelledBy="lbl"
        describedBy="err"
        invalid
        value={v}
        onChange={(x) => {
          setV(x);
          onValue?.(x);
        }}
      />
      <p id="err">ошибка</p>
      <button type="button">дальше</button>
    </>
  );
}

const fields = () =>
  ['День', 'Месяц', 'Год'].map((l) => screen.getByLabelText<HTMLInputElement>(l));
const values = () => fields().map((f) => f.value);

afterEach(cleanup);

describe('DateFields', () => {
  it('ввод подряд 14031990 → 14 / 03 / 1990, фокус сам переходит', async () => {
    const user = userEvent.setup();
    let last: DateParts = EMPTY;
    render(<Harness onValue={(v) => (last = v)} />);
    await user.click(fields()[0]!);
    await user.keyboard('14031990');
    expect(values()).toEqual(['14', '03', '1990']);
    expect(last).toEqual({ day: '14', month: '03', year: '1990' });
    expect(document.activeElement).toBe(fields()[2]);
  });

  it('однозначная цифра: «4» переводит фокус и дополняется нулём, «1» + уход из поля → 01', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(fields()[0]!);
    await user.keyboard('4');
    expect(document.activeElement).toBe(fields()[1]);
    expect(values()[0]).toBe('04');
    await user.keyboard('1');
    await user.click(screen.getByRole('button', { name: 'дальше' }));
    expect(values()).toEqual(['04', '01', '']);
  });

  it('Backspace в пустом поле возвращает в предыдущее', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(fields()[0]!);
    await user.keyboard('14031990');
    await user.keyboard('{Backspace>4/}');
    expect(values()).toEqual(['14', '03', '']);
    await user.keyboard('{Backspace}');
    expect(document.activeElement).toBe(fields()[1]);
    await user.keyboard('{Backspace}{Backspace}{Backspace}');
    expect(document.activeElement).toBe(fields()[0]);
    expect(values()).toEqual(['14', '', '']);
  });

  it('вставка 14.03.2001 раскладывается по полям', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(fields()[0]!);
    await user.paste('14.03.2001');
    expect(values()).toEqual(['14', '03', '2001']);
  });

  it('группа подписана, поля ссылаются на ошибку', () => {
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'дата рождения' });
    expect(group).toBeTruthy();
    for (const f of fields()) {
      expect(f.getAttribute('aria-describedby')).toBe('err');
      expect(f.getAttribute('aria-invalid')).toBe('true');
    }
  });
});
