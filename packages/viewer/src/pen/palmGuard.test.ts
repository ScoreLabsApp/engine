import { afterEach, describe, expect, it } from 'vitest';

import {
  PALM_WINDOW_MS,
  classifyTouches,
  fingersOf,
  isPalm,
  notePenActivity,
  onlyPalms,
  resetPalmGuard,
} from './palmGuard';

const touch = (identifier: number, extra: Record<string, unknown> = {}) =>
  ({ identifier, radiusX: 5, radiusY: 5, ...extra }) as unknown as Touch;

const event = (type: string, changed: Touch[], touches: Touch[]) =>
  ({ type, changedTouches: changed, touches }) as unknown as TouchEvent;

describe('palmGuard', () => {
  afterEach(() => resetPalmGuard());

  it('leaves fingers alone until a pen has been used', () => {
    expect(isPalm({ width: 80, height: 80 })).toBe(false);
  });

  it('takes touches for the writing hand while the pen is down or just lifted', () => {
    notePenActivity('down', 1000);
    expect(isPalm({ width: 8, height: 8 }, 1200)).toBe(true);
    notePenActivity('up', 1300);
    expect(isPalm({ width: 8, height: 8 }, 1300 + PALM_WINDOW_MS - 1)).toBe(true);
    expect(isPalm({ width: 8, height: 8 }, 1300 + PALM_WINDOW_MS + 1)).toBe(false);
    // A contact as broad as a palm is one whenever a pen is in use on the page.
    expect(isPalm({ width: 70, height: 50 }, 10_000)).toBe(true);
  });

  it('keeps palms out of the finger count until they lift', () => {
    notePenActivity('down', performance.now());
    const palm = touch(1);
    classifyTouches(event('touchstart', [palm], [palm]));
    expect(onlyPalms(event('touchmove', [palm], [palm]))).toBe(true);

    resetPalmGuard();
    classifyTouches(event('touchstart', [palm], [palm])); // no pen: a finger
    expect(fingersOf([palm] as unknown as TouchList)).toHaveLength(1);
  });

  it('never counts the pencil itself as a finger', () => {
    const pencil = touch(9, { touchType: 'stylus' });
    expect(fingersOf([pencil, touch(2)] as unknown as TouchList).map((t) => t.identifier)).toEqual([
      2,
    ]);
  });
});
