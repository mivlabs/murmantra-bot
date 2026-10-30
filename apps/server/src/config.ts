// Единственное место, где разрешён process.env (см. CLAUDE.md, правило 6).
// Zod-схема появится в куске 02.
export const nodeEnv = process.env.NODE_ENV ?? 'development';
