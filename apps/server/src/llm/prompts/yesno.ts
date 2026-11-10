import { getCard } from '@ezokot/core';
import type { YesNoInput } from '../inputs';
import { buildSystem } from './common';
import { tag, type ProductPrompt } from './format';

const INSTRUCTIONS = `Да или нет: одна карта и готовый вердикт. Вердикт (да, нет, возможно) определила программа, ты его не меняешь и не смягчаешь до противоположного. Начни с прямого ответа в первом предложении, затем 1–2 предложения почему, опираясь на карту, и одно предложение про нюанс или условие. Всего 50–90 слов, один абзац. Для «возможно» честно скажи, от чего зависит ответ.`;

const EXAMPLES = `Пример входа:
Вопрос: <question>Стоит ли мне завтра сказать начальнику про повышение?</question>
Карта: Колесница (прямая). Ключевые слова: движение, воля, победа, уверенность. Значение: Ты набираешь ход и можешь взять управление в свои руки.
Вердикт: да

Пример ответа:
# Да, и без лишних извинений
Да, говори. Колесница про движение и уверенность: разгон уже есть, и разговор сейчас будет выглядеть как следующий шаг, а не как просьба о милости.

Подготовь два-три факта о том, что изменилось в твоей работе за год, и назови цифру, а не «как получится».
## Совет
Скажи про повышение первым делом на встрече, пока энергия на подъёме.
## Цитата
Когда ты в движении, просить своё легче.`;

const VERDICT_RU = { yes: 'да', no: 'нет', maybe: 'возможно' } as const;

export const yesNoPrompt: ProductPrompt<YesNoInput> = {
  system: buildSystem(INSTRUCTIONS, EXAMPLES),
  buildUser: ({ card: drawn, verdict, question }) => {
    const card = getCard(drawn.cardId);
    const keywords = drawn.reversed ? card.keywords_reversed : card.keywords_upright;
    const meaning = drawn.reversed ? card.meaning_reversed : card.meaning_upright;
    return [
      question ? `Вопрос: ${tag('question', question)}` : 'Вопрос: не задан, общий ответ да или нет.',
      `Карта: ${card.name_ru} (${drawn.reversed ? 'перевёрнутая' : 'прямая'}). Ключевые слова: ${keywords.join(', ')}. Значение: ${meaning}`,
      `Вердикт: ${VERDICT_RU[verdict]}`,
    ].join('\n');
  },
};
