import type { LlmKind, ProductInputs } from '../inputs';
import { compatFullPrompt } from './compat_full';
import { compatTeaserPrompt } from './compat_teaser';
import { dailyCardPrompt } from './daily_card';
import type { ProductPrompt } from './format';
import { followupPrompt } from './followup';
import { horaryPrompt } from './horary';
import { matrixFullPrompt } from './matrix_full';
import { matrixPortraitPrompt } from './matrix_portrait';
import { natalFullPrompt } from './natal_full';
import { tarot3Prompt } from './tarot3';
import { tarot5Prompt } from './tarot5';
import { yesNoPrompt } from './yesno';

export type { ProductPrompt } from './format';

export const PROMPTS: { readonly [K in LlmKind]: ProductPrompt<ProductInputs[K]> } = {
  daily_card: dailyCardPrompt,
  yesno: yesNoPrompt,
  tarot3: tarot3Prompt,
  tarot5: tarot5Prompt,
  followup: followupPrompt,
  matrix_portrait: matrixPortraitPrompt,
  matrix_full: matrixFullPrompt,
  compat_teaser: compatTeaserPrompt,
  compat_full: compatFullPrompt,
  horary: horaryPrompt,
  natal_full: natalFullPrompt,
};
