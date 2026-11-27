import { afterEach, describe, expect, it, vi } from 'vitest';

import { isPhoneScreen } from './device';

describe('isPhoneScreen', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stub = (width: number, height: number, innerWidth = width): void => {
    vi.stubGlobal('window', { screen: { width, height }, innerWidth, innerHeight: height });
  };

  it('counts a phone turned sideways, which is wider than 600 px', () => {
    stub(844, 390);
    expect(isPhoneScreen()).toBe(true);
  });

  it('leaves out an iPad mini and a narrow desktop window', () => {
    stub(744, 1133);
    expect(isPhoneScreen()).toBe(false);
    stub(1440, 900, 420);
    expect(isPhoneScreen()).toBe(false);
  });
});
