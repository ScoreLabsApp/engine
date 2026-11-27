import { afterEach, describe, expect, it, vi } from 'vitest';

import { generateUuid, toRomanNumeral } from '../../src/utils/string';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('generateUuid', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns a v4 uuid from crypto.randomUUID', () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateUuid()));

    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });

  it('falls back to a v4-shaped uuid without crypto.randomUUID', () => {
    vi.stubGlobal('crypto', {});

    const ids = new Set(Array.from({ length: 50 }, () => generateUuid()));

    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });
});

describe('toRomanNumeral', () => {
  it.each([
    [1, 'I'],
    [2, 'II'],
    [3, 'III'],
    [4, 'IV'],
    [5, 'V'],
    [9, 'IX'],
    [14, 'XIV'],
    [40, 'XL'],
    [90, 'XC'],
    [400, 'CD'],
    [900, 'CM'],
    [1994, 'MCMXCIV'],
    [2026, 'MMXXVI'],
    [3999, 'MMMCMXCIX'],
  ])('%i -> %s', (num, roman) => {
    expect(toRomanNumeral(num)).toBe(roman);
  });

  it('returns an empty string for zero, negatives and fractions', () => {
    expect(toRomanNumeral(0)).toBe('');
    expect(toRomanNumeral(-3)).toBe('');
    expect(toRomanNumeral(2.5)).toBe('');
    expect(toRomanNumeral(Number.NaN)).toBe('');
  });
});
