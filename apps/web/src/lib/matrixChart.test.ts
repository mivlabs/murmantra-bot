import { calcMatrix, POINT_IDS } from '@ezokot/core/browser';
import { describe, expect, it } from 'vitest';
import {
  AGE_MARKS,
  CHART_POINTS,
  checkCalcDate,
  KEY_ROWS,
  matrixFromInput,
  PURPOSE_ROWS,
  rowNumbers,
  SIZE,
} from './matrixChart';

describe('раскладка схемы матрицы', () => {
  it('каждая точка матрицы есть либо на схеме, либо в таблице предназначений, ровно один раз', () => {
    const onChart = CHART_POINTS.map((p) => p.id);
    expect(new Set(onChart).size).toBe(onChart.length);
    const inPurpose = PURPOSE_ROWS.flatMap((r) => r.ids);
    expect([...onChart, ...inPurpose].sort()).toEqual([...POINT_IDS].sort());
  });

  it('кружки не налезают друг на друга и не вылезают за поле', () => {
    for (const [i, p] of CHART_POINTS.entries()) {
      expect(p.x - p.r).toBeGreaterThanOrEqual(0);
      expect(p.y - p.r).toBeGreaterThanOrEqual(0);
      expect(p.x + p.r).toBeLessThanOrEqual(SIZE);
      expect(p.y + p.r).toBeLessThanOrEqual(SIZE);
      for (const q of CHART_POINTS.slice(i + 1)) {
        const gap = Math.hypot(p.x - q.x, p.y - q.y) - p.r - q.r;
        expect(gap, `${p.id} и ${q.id}`).toBeGreaterThan(2);
      }
    }
  });

  it('классическая ориентация: день слева, месяц сверху, год справа, задача снизу', () => {
    const at = (id: string) => CHART_POINTS.find((p) => p.id === id)!;
    expect(at('A').x).toBeLessThan(at('E').x);
    expect(at('B').y).toBeLessThan(at('E').y);
    expect(at('C').x).toBeGreaterThan(at('E').x);
    expect(at('D').y).toBeGreaterThan(at('E').y);
  });

  it('возраст по кругу от 0 до 70, подписи внутри поля', () => {
    expect(AGE_MARKS.map((a) => a.age)).toEqual([0, 10, 20, 30, 40, 50, 60, 70]);
    for (const a of AGE_MARKS) {
      expect(a.x).toBeGreaterThan(0);
      expect(a.x).toBeLessThan(SIZE);
    }
  });

  it('эталон 27.09.1981 из docs/matrix-method.md читается по строкам', () => {
    const m = calcMatrix({ y: 1981, m: 9, d: 27 });
    const row = (title: string) =>
      rowNumbers(
        m,
        KEY_ROWS.find((r) => r.title === title)!,
      );
    expect(row('Кармический хвост')).toBe('21 – 4 – 10');
    expect(row('Центр')).toBe('11');
    expect(row('Канал денег')).toBe('21 – 9 – 6');
    expect(row('Канал отношений')).toBe('3 – 9 – 6');
  });
});

describe('checkCalcDate', () => {
  const now = new Date('2026-11-18T10:00:00Z');
  it('недонабранная дата: не ок и без ошибки', () => {
    expect(checkCalcDate({ day: '1', month: '', year: '' }, now)).toEqual({ ok: false });
    expect(checkCalcDate({ day: '14', month: '03', year: '200' }, now)).toEqual({ ok: false });
  });
  it('несуществующая дата и будущее: ошибка', () => {
    expect(checkCalcDate({ day: '31', month: '02', year: '2001' }, now).error).toBeTruthy();
    expect(checkCalcDate({ day: '01', month: '01', year: '2027' }, now).error).toBeTruthy();
    expect(checkCalcDate({ day: '01', month: '01', year: '1899' }, now).error).toBeTruthy();
  });
  it('ребёнок и бабушка считаются', () => {
    expect(checkCalcDate({ day: '01', month: '06', year: '2024' }, now)).toMatchObject({
      ok: true,
      date: { y: 2024, m: 6, d: 1 },
    });
    expect(checkCalcDate({ day: '09', month: '05', year: '1935' }, now).ok).toBe(true);
  });
});

describe('matrixFromInput', () => {
  it('матрица сервера проходит, чужое и битое нет', () => {
    const matrix = calcMatrix({ y: 2001, m: 3, d: 14 });
    expect(matrixFromInput({ matrix })).toEqual(matrix);
    expect(matrixFromInput(null)).toBeNull();
    expect(matrixFromInput({ cards: [] })).toBeNull();
    expect(matrixFromInput({ matrix: { ...matrix, E: 23 } })).toBeNull();
    expect(matrixFromInput({ matrix: { ...matrix, A: undefined } })).toBeNull();
  });
});
