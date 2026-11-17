import { useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * Стек обработчиков «Назад». Верхний (открытая шторка, диалог) получает нажатие раньше роутера:
 * кнопка Telegram сначала закрывает шторку, потом уводит на предыдущий экран.
 */
const handlers: Array<() => void> = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function pushBackHandler(fn: () => void): () => void {
  handlers.push(fn);
  emit();
  return () => {
    const i = handlers.lastIndexOf(fn);
    if (i >= 0) handlers.splice(i, 1);
    emit();
  };
}

/** Вызывает верхний обработчик. false, если стек пуст (тогда назад по истории). */
export function runBackHandler(): boolean {
  const top = handlers[handlers.length - 1];
  if (!top) return false;
  top();
  return true;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useHasBackHandler(): boolean {
  return useSyncExternalStore(subscribe, () => handlers.length > 0);
}

/** Пока `active`, «Назад» (Telegram и Escape) вызывает `fn`. */
export function useBackHandler(active: boolean, fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => (active ? pushBackHandler(() => ref.current()) : undefined), [active]);
}
