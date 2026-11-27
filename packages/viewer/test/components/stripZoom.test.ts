// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import {
  STRIP_ZOOM_STEPS,
  nextStripZoom,
  rememberStripZoom,
  savedStripZoom,
} from '../../src/components/Conductor/conductorPrefs';

const storage = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
  },
  writable: true,
});

describe('conductor stand zoom', () => {
  beforeEach(() => storage.clear());

  it('fits every part until someone picks a size, then remembers it', () => {
    expect(savedStripZoom()).toBe('fit');
    rememberStripZoom(0.75);
    expect(savedStripZoom()).toBe(0.75);
    rememberStripZoom('fit');
    expect(savedStripZoom()).toBe('fit');
  });

  it('ignores a stored size that is not a size', () => {
    storage.set('scorelabs_maestro_strip_zoom', 'huge');
    expect(savedStripZoom()).toBe('fit');
  });

  it('steps from a fitted size to the neighbouring steps', () => {
    expect(nextStripZoom(0.83, 1)).toBe(0.9);
    expect(nextStripZoom(0.83, -1)).toBe(0.75);
    expect(nextStripZoom(1, 1)).toBe(1.25);
  });

  it('stays put at either end', () => {
    expect(nextStripZoom(STRIP_ZOOM_STEPS[0], -1)).toBe(STRIP_ZOOM_STEPS[0]);
    const last = STRIP_ZOOM_STEPS[STRIP_ZOOM_STEPS.length - 1];
    expect(nextStripZoom(last, 1)).toBe(last);
  });
});
