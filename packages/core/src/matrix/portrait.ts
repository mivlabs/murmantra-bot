import type { Matrix, PointId } from './calc';
import { getMatrixArcana, type MatrixArcana } from './arcana';

export const PORTRAIT_ROLES = ['personality', 'talents', 'task'] as const;
export type PortraitRole = (typeof PORTRAIT_ROLES)[number];

/** Какая точка матрицы отвечает за какую из «3 главных энергий» (docs/matrix-method.md, раздел 3). */
export const PORTRAIT_POINTS: Readonly<Record<PortraitRole, PointId>> = {
  personality: 'A',
  talents: 'B',
  task: 'D',
};

export const PORTRAIT_TITLES_RU: Readonly<Record<PortraitRole, string>> = {
  personality: 'Личность',
  talents: 'Таланты',
  task: 'Задача',
};

export interface PortraitEnergy {
  role: PortraitRole;
  title: string;
  point: PointId;
  arcana: MatrixArcana;
}

export interface Portrait {
  energies: readonly [PortraitEnergy, PortraitEnergy, PortraitEnergy];
}

/** Три главные энергии для бесплатного портрета. */
export function buildPortrait(matrix: Matrix): Portrait {
  const [personality, talents, task] = PORTRAIT_ROLES.map((role) => {
    const point = PORTRAIT_POINTS[role];
    return { role, title: PORTRAIT_TITLES_RU[role], point, arcana: getMatrixArcana(matrix[point]) };
  });
  return { energies: [personality!, talents!, task!] };
}

/** Данные для LLM-промпта: только названия и ключевые слова, расчёты уже сделаны кодом. */
export function portraitPromptData(portrait: Portrait) {
  return portrait.energies.map((e) => ({
    role: e.title,
    arcana: e.arcana.name_ru,
    plus: e.arcana.keywords_plus,
    minus: e.arcana.keywords_minus,
    description: e.arcana.description,
  }));
}

/** Шаблонный текст без LLM (фоллбэк при исчерпанном лимите или недоступном API). */
export function portraitFallbackText(portrait: Portrait): string {
  return portrait.energies
    .map(
      (e) =>
        `${e.title}: ${e.arcana.name_ru}. ${e.arcana.description} Сильные стороны: ${e.arcana.keywords_plus.join(', ')}.`,
    )
    .join('\n\n');
}
