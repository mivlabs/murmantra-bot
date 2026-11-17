// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LooseLeaf, TEAR_DISTANCE } from './Leaf';

const setup = () => {
  const onTear = vi.fn(() => Promise.resolve(true));
  render(
    <LooseLeaf onTear={onTear} label="Вчерашний листок">
      <p>16</p>
    </LooseLeaf>,
  );
  return { onTear, leaf: screen.getByRole('button', { name: /Вчерашний листок/ }) };
};
type Phase = 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel';
/** В jsdom у PointerEvent нет координат, дописываем их сами. */
const fire = (type: Phase, el: HTMLElement, y: number, x = 100) => {
  const ev = createEvent[type](el, { button: 0 });
  Object.defineProperty(ev, 'clientX', { value: x });
  Object.defineProperty(ev, 'clientY', { value: y });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  fireEvent(el, ev);
};

afterEach(cleanup);

describe('LooseLeaf: отрыв листка', () => {
  it('недотянули и отпустили: листок возвращается', () => {
    const { onTear, leaf } = setup();
    fire('pointerDown', leaf, 300);
    fire('pointerMove', leaf, 300 + TEAR_DISTANCE - 10);
    fire('pointerUp', leaf, 300 + TEAR_DISTANCE - 10);
    expect(onTear).not.toHaveBeenCalled();
    expect(leaf.style.transform).toContain('translate(12px, 276px)');
  });

  it('перетянули порог: рвётся один раз и назад не приклеивается, даже если палец вернулся', () => {
    const { onTear, leaf } = setup();
    fire('pointerDown', leaf, 300);
    fire('pointerMove', leaf, 300 + TEAR_DISTANCE + 4);
    // после отрыва листок идёт за пальцем и вбок
    fire('pointerMove', leaf, 310, 140);
    expect(leaf.style.transform).toContain('translate(52px, 286px)');
    expect(onTear).not.toHaveBeenCalled();
    fire('pointerUp', leaf, 310, 140);
    expect(onTear).toHaveBeenCalledTimes(1);
    expect(leaf.style.pointerEvents).toBe('none');
  });

  it('отмена жеста после отрыва всё равно роняет листок, до отрыва возвращает', () => {
    const { onTear, leaf } = setup();
    fire('pointerDown', leaf, 300);
    fire('pointerMove', leaf, 340);
    fire('pointerCancel', leaf, 340);
    expect(onTear).not.toHaveBeenCalled();
    fire('pointerDown', leaf, 300);
    fire('pointerMove', leaf, 400);
    fire('pointerCancel', leaf, 400);
    expect(onTear).toHaveBeenCalledTimes(1);
  });

  it('касание без движения отрывает без жеста', () => {
    const { onTear, leaf } = setup();
    fire('pointerDown', leaf, 300);
    fire('pointerUp', leaf, 300);
    expect(onTear).toHaveBeenCalledTimes(1);
  });

  it('Enter отрывает листок', () => {
    const { onTear, leaf } = setup();
    fireEvent.keyDown(leaf, { key: 'Enter' });
    expect(onTear).toHaveBeenCalledTimes(1);
  });
});
