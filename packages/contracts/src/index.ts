import { z } from 'zod';

export const ErrorCode = z.enum([
  'unauthorized',
  'not_onboarded',
  'payment_required',
  'limit_reached',
  'safety_refused',
  'not_found',
  'conflict',
  'validation_error',
  'internal',
  'unavailable',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ApiError = z.object({
  error: z.object({ code: ErrorCode, message: z.string() }),
});
export type ApiError = z.infer<typeof ApiError>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД');

/** Профиль. Балансы и лимиты добавит срез 09, пока опциональны. */
export const Me = z.object({
  id: z.number().int(),
  first_name: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  birth_date: isoDate.nullable(),
  city_id: z.number().int().nullable(),
  tz: z.string(),
  ref_code: z.string(),
  push_enabled: z.boolean(),
  push_hour: z.number().int(),
  onboarded: z.boolean(),
  is_admin: z.boolean(),
  balances: z.record(z.string(), z.number().int()).optional(),
  limits: z.record(z.string(), z.boolean()).optional(),
});
export type Me = z.infer<typeof Me>;

export const BIRTH_DATE_MIN = '1930-01-01';
export const DISPLAY_NAME_MAX = 40;

export const OnboardingRequest = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, 'Напиши, как к тебе обращаться')
    .max(DISPLAY_NAME_MAX, `Имя не длиннее ${DISPLAY_NAME_MAX} символов`),
  birth_date: isoDate,
});
export type OnboardingRequest = z.infer<typeof OnboardingRequest>;

export const PatchMeRequest = z
  .object({
    city_id: z.number().int().positive(),
    push_enabled: z.boolean(),
    push_hour: z.number().int().min(6, 'Час от 6 до 12').max(12, 'Час от 6 до 12'),
    tz: z.string().min(1),
  })
  .partial()
  .strict();
export type PatchMeRequest = z.infer<typeof PatchMeRequest>;
