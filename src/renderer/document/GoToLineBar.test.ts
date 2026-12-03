import { describe, expect, it } from 'vitest';
import { lineTyped } from './GoToLineBar';

describe('lineTyped', () => {
  it('reads a whole number, kept within the document', () => {
    expect(lineTyped(' 42 ', 100)).toBe(42);
    expect(lineTyped('0', 100)).toBe(1);
    expect(lineTyped('500', 100)).toBe(100);
  });

  it('reads nothing else', () => {
    for (const value of ['', 'x', '4.5', '-3', '1e3']) expect(lineTyped(value, 100)).toBeNull();
  });
});
