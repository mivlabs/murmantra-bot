// @vitest-environment jsdom
import type { AddressForm } from '@ezokot/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddressChoice } from './Choice';

afterEach(cleanup);

function Harness({ onPick }: { onPick: (v: AddressForm) => void }) {
  const [v, setV] = useState<AddressForm | null>(null);
  return (
    <>
      <span id="lbl">В каком роде о тебе писать</span>
      <AddressChoice
        value={v}
        labelledBy="lbl"
        onChange={(next) => {
          setV(next);
          onPick(next);
        }}
      />
    </>
  );
}

describe('AddressChoice', () => {
  it('сначала ничего не выбрано: род за человека не угадываем', () => {
    render(<Harness onPick={() => {}} />);
    const group = screen.getByRole('radiogroup', { name: 'В каком роде о тебе писать' });
    expect(group).toBeTruthy();
    for (const r of screen.getAllByRole('radio'))
      expect(r.getAttribute('aria-checked')).toBe('false');
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'В женском',
      'В мужском',
      'Без рода',
    ]);
  });

  it('выбор отмечается и уходит наружу один раз', () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const f = screen.getByRole('radio', { name: 'В женском' });
    fireEvent.click(f);
    fireEvent.click(f);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith('f');
    expect(f.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Без рода' }));
    expect(onPick).toHaveBeenLastCalledWith('neutral');
  });
});
