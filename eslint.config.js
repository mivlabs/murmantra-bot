import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', 'ezokot-prompts/**', 'docs/**', 'tools/deck/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: 'process.env разрешён только в apps/server/src/config.ts',
        },
      ],
    },
  },
  {
    files: ['apps/server/src/config.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
);
