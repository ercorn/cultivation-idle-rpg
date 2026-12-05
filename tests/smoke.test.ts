import { describe, it, expect } from 'vitest';

describe('toolchain smoke check', () => {
  it('runs vitest in strict TypeScript', () => {
    expect(1 + 1).toBe(2);
  });
});
