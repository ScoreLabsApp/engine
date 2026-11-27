import { Accidental } from '@scorelabs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { accidentalAdvanceSpaces } from '../../rendering/glyphs/AccidentalGlyphs';
import { keySignatureSpan } from '../../rendering/glyphs/SignatureGlyphs';
import { SMUFL, smuflAdvanceSpaces } from '../../rendering/glyphs/smufl';
import { configureMusicFont, ensureMusicFont, isMusicFontReady } from '../../rendering/musicFont';

/**
 * A glyph measured before the music font has loaded is measured in a fallback font, and must
 * not outlive the font's arrival.
 *
 * It did: `smuflAdvanceSpaces` cached every answer, and nothing cleared the cache when the font
 * loaded. A sharp measured during the first paint was 2.9 spaces wide for the rest of the page,
 * and a four-sharp key signature stepped by it walked through the time signature beside it.
 *
 * The canvas here measures the way a browser does: a private-use codepoint comes back as a wide
 * tofu box until the font is loaded, and at its real width afterwards.
 */
const TOFU_SPACES = 2.9;
const SHARP_SPACES = 0.996;
const NOTEHEAD_SPACES = 1.18;
let fontLoaded = false;

const saved: {
  getContext?: typeof HTMLCanvasElement.prototype.getContext;
  fontFace?: unknown;
  fonts?: PropertyDescriptor;
} = {};

beforeAll(() => {
  saved.getContext = HTMLCanvasElement.prototype.getContext;
  saved.fontFace = (globalThis as Record<string, unknown>).FontFace;
  saved.fonts = Object.getOwnPropertyDescriptor(document, 'fonts');

  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
    if (type !== '2d') return null;
    const ctx = {
      font: '',
      measureText(text: string) {
        const px = parseFloat(ctx.font) || 10;
        const perSpace = px / 4;
        const spaces = !fontLoaded
          ? TOFU_SPACES
          : text === SMUFL.accidentalSharp
            ? SHARP_SPACES
            : text === ''
              ? NOTEHEAD_SPACES
              : 1;
        return {
          width: spaces * perSpace * text.length,
          actualBoundingBoxAscent: perSpace,
          actualBoundingBoxDescent: perSpace,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: spaces * perSpace,
        };
      },
    };
    return ctx as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;

  (globalThis as Record<string, unknown>).FontFace = class {
    load() {
      fontLoaded = true;
      return Promise.resolve(this);
    }
  };
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { check: () => false, add: () => {} },
  });
});

afterAll(() => {
  HTMLCanvasElement.prototype.getContext = saved.getContext!;
  (globalThis as Record<string, unknown>).FontFace = saved.fontFace;
  if (saved.fonts) Object.defineProperty(document, 'fonts', saved.fonts);
  else delete (document as unknown as Record<string, unknown>).fonts;
});

describe('music-font measurements across the font loading', () => {
  it('reads no accidental advance before the font is ready, so the fallback step is used', () => {
    configureMusicFont('bravura.woff2');
    expect(isMusicFontReady()).toBe(false);
    expect(accidentalAdvanceSpaces(Accidental.Sharp)).toBeUndefined();
  });

  it('forgets a glyph measured in the fallback font once the real one arrives', async () => {
    configureMusicFont('bravura.woff2');

    // The first paint: a sharp measured while the page is still on the fallback font.
    expect(smuflAdvanceSpaces(SMUFL.accidentalSharp)).toBeCloseTo(TOFU_SPACES, 3);

    await expect(ensureMusicFont()).resolves.toBe(true);
    expect(isMusicFontReady()).toBe(true);

    expect(smuflAdvanceSpaces(SMUFL.accidentalSharp)).toBeCloseTo(SHARP_SPACES, 3);
    expect(accidentalAdvanceSpaces(Accidental.Sharp)).toBeCloseTo(SHARP_SPACES, 3);
  });

  it('steps a key signature by the real sharp, not the tofu box', () => {
    // Four sharps at a staff space of 10: each is its own width plus the gap between signs,
    // well under two spaces — not the three spaces a poisoned measurement gave them.
    const width = keySignatureSpan(4, 0, 10, 9);
    expect(width / 10 / 4).toBeLessThan(1.5);
    expect(width / 10 / 4).toBeGreaterThan(SHARP_SPACES);
  });
});
