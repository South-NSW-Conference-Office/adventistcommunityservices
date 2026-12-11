import { describe, expect, it } from 'vitest';
import { joinPlace } from '../place';

describe('joinPlace', () => {
  it('joins every part that has text', () => {
    expect(joinPlace('Albury', 'NSW')).toBe('Albury, NSW');
  });

  it('leaves out an empty town instead of starting with a comma', () => {
    expect(joinPlace('', 'NSW')).toBe('NSW');
    expect(joinPlace(undefined, 'ACT')).toBe('ACT');
    expect(joinPlace('  ', 'NSW')).toBe('NSW');
  });

  it('leaves out an empty state instead of ending with a comma', () => {
    expect(joinPlace('Albury', null)).toBe('Albury');
  });

  it('is empty when nothing is known', () => {
    expect(joinPlace(undefined, '')).toBe('');
  });
});
