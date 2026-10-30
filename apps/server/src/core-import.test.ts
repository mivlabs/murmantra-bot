import { placeholder } from '@ezokot/core';
import { expect, it } from 'vitest';

it('imports @ezokot/core via workspace', () => {
  expect(placeholder).toBe('core');
});
