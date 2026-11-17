import { describe, expect, it } from 'vitest';
import { judge } from './index';
import { chartWith } from './test-support/testkit';

/**
 * Хрестоматийные разборы. Точных данных карт Лилли (Christian Astrology) с проверенными
 * положениями под рукой нет: его карты построены по таблицам XVII века и юлианскому календарю,
 * а по памяти долготы восстанавливать нельзя. Поэтому здесь сконструированные карты, каждая
 * воспроизводит классическую конфигурацию из учебников и её традиционный вердикт.
 * Положения в долготах (0° = 0° Овна), скорости средние, если не указаны; дома равные от ASC.
 */
describe('textbook horary configurations', () => {
  it('1. «Возьмут ли на работу?»: трин сигнификаторов с рецепцией → да, уверенно', () => {
    // ASC 15° Близнецов: ты = Меркурий. 10 дом 15° Рыб: работа = Юпитер в обители.
    // Меркурий 10° Рака (1.4°/сут) идёт к трину с Юпитером 15° Рыб; Юпитер экзальтирован в Раке → принимает Меркурий.
    const chart = chartWith(
      { mercury: { lon: 100, speed: 1.4 }, jupiter: { lon: 345, speed: 0.08 } },
      75,
    );
    const j = judge({ chart, quesitedHouse: 10 });
    expect(j.significators).toMatchObject({ querent: 'mercury', quesited: 'jupiter' });
    expect(j).toMatchObject({ verdict: 'yes', confidence: 'high', reason: 'perfection' });
    expect(j.testimonies.map((t) => t.id)).toContain('reception:quesited_receives_querent');
    expect(j.timing?.approximate).toBe(true);
  });

  it('2. «Вернётся ли бывший?»: сигнификаторы не связаны, Луна без курса → нет', () => {
    const chart = chartWith({ venus: { lon: 100 }, mars: { lon: 233 } });
    const j = judge({ chart, quesitedHouse: 7 });
    expect(j).toMatchObject({ verdict: 'no', confidence: 'high', reason: 'no_perfection' });
    expect(j.considerations.map((c) => c.id)).toContain('void_moon');
  });

  it('3. «Подпишут ли договор?»: трин есть, но Сатурн раньше аспектирует Венеру (запрещение) → нет', () => {
    const chart = chartWith({ venus: { lon: 130 }, mars: { lon: 255 }, saturn: { lon: 12 } });
    const j = judge({ chart, quesitedHouse: 7 });
    expect(j.verdict).toBe('no');
    expect(j.testimonies.find((t) => t.id === 'prohibition')?.data.by).toBe('saturn');
  });

  it('4. Передача света через Меркурий: прямого аспекта нет, сводит посредник → неясно', () => {
    const chart = chartWith({
      venus: { lon: 100 },
      mars: { lon: 233 },
      mercury: { lon: 101, speed: 1.6 },
    });
    const j = judge({ chart, quesitedHouse: 7 });
    expect(j).toMatchObject({ verdict: 'unclear', reason: 'translation_or_collection' });
  });

  it('5. Ранний асцендент: даже при трине карта нерадикальна → пока рано спрашивать', () => {
    const chart = chartWith({ venus: { lon: 130 }, mars: { lon: 255 } }, 181);
    const j = judge({ chart, quesitedHouse: 7 });
    expect(j).toMatchObject({ verdict: 'unclear', radical: false, reason: 'not_radical' });
    expect(j.considerations[0]!.text_ru).toContain('пока рано спрашивать');
    expect(j.timing).toBeUndefined();
  });

  it('6. Оппозиция при взаимной рецепции: сбудется, но с сожалением → да, слабое', () => {
    const chart = chartWith({ venus: { lon: 10 }, mars: { lon: 195 } });
    const j = judge({ chart, quesitedHouse: 7 });
    expect(j).toMatchObject({ verdict: 'yes', confidence: 'low' });
    const ids = j.testimonies.map((t) => t.id);
    expect(ids).toContain('mutual_reception');
    expect(j.testimonies.find((t) => t.id === 'perfection')?.text_ru_short).toContain(
      'с сожалением',
    );
  });

  it('7. Общий управитель (ASC Овен, вопрос 8 дома): решает Луна, её секстиль к Марсу → да', () => {
    const chart = chartWith({ moon: { lon: 18 }, mars: { lon: 83 } }, 15);
    const j = judge({ chart, quesitedHouse: 8 });
    expect(j.significators).toMatchObject({ sameRuler: true, pair: ['moon', 'mars'] });
    expect(j).toMatchObject({ verdict: 'yes', confidence: 'medium' });
    // Быстрая планета пары Луна: 1 дом (угловой) в Овне (кардинальный) → дни.
    expect(j.timing?.unit).toBe('days');
  });
});
