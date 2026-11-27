import {
  MUSIC_FONT_FAMILY,
  SMUFL,
  resetSmuflAdvanceCache,
  setSmuflMeasurementsTrusted,
} from './glyphs/smufl';

/**
 * Loading the SMuFL music font, and knowing whether it is safe to draw with.
 *
 * Canvas text silently falls back to another family when the requested one is missing, and the
 * fallback for a private-use codepoint is a blank or a tofu box. So every caller has to be able
 * to ask "is the music font really there" and keep its hand-drawn path for when it is not —
 * which is also what keeps the unit suite working, since jsdom has no font loading at all.
 *
 * The font is registered once per document and cached. A host that already provides Bravura —
 * through the Fontsource CSS, a `<link>`, or its own `@font-face` — is detected and left alone.
 */

/** Set by `configureMusicFont`; otherwise the copy bundled with this package is used. */
let configuredUrl: string | undefined;

let loadState: 'idle' | 'loading' | 'ready' | 'unavailable' = 'idle';
let loadPromise: Promise<boolean> | undefined;

/**
 * Point the loader at a different copy of the font.
 *
 * For a host that serves its own assets and would rather not have the library fetch one. Must
 * be called before the first render; afterwards the face is already registered.
 */
export function configureMusicFont(url: string | undefined): void {
  configuredUrl = url;
  loadState = 'idle';
  loadPromise = undefined;
  setSmuflMeasurementsTrusted(false);

  // Glyph advances are measured from the face and cached. Pointing at a different font without
  // clearing them would leave the page drawing one font's shapes in another font's widths.
  resetSmuflAdvanceCache();
}

/** Whether the music font is loaded and glyphs drawn with it will be real. */
export function isMusicFontReady(): boolean {
  return loadState === 'ready';
}

/**
 * Whether the browser reports the family as available at a usable size.
 *
 * `document.fonts.check` answers for the family as a whole. It is the cheap half of the test;
 * `glyphsAreReal` below is the half that catches a *different* font claiming the same name.
 */
function familyIsAvailable(): boolean {
  if (typeof document === 'undefined' || !document.fonts) return false;
  try {
    return document.fonts.check(`16px "${MUSIC_FONT_FAMILY}"`);
  } catch {
    return false;
  }
}

/**
 * Whether a known glyph measures the way the SMuFL spec says it should.
 *
 * A notehead is one staff space tall and about 1.18 wide, and one em is four staff spaces — so
 * at 100px the black notehead advances about 29.5px. A fallback font asked for a private-use
 * codepoint gives a blank or a tofu box, neither of which lands near that. This is what stops a
 * half-loaded or wrong "Bravura" being drawn with as if it were the real thing.
 */
function glyphsAreReal(): boolean {
  if (typeof document === 'undefined') return false;

  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return false;

    ctx.font = `100px "${MUSIC_FONT_FAMILY}"`;
    const noteheadBlack = '\uE0A4';
    const { width } = ctx.measureText(noteheadBlack);

    return width > 20 && width < 40;
  } catch {
    return false;
  }
}

/**
 * The font is real from here on. Anything measured before this was measured in a fallback
 * font, so it is thrown away, and measurements start being kept.
 */
function markReady(): void {
  loadState = 'ready';
  resetSmuflAdvanceCache();
  setSmuflMeasurementsTrusted(true);
}

/**
 * Make the music font available, once.
 *
 * Resolves to whether drawing with it is safe. Never throws and never rejects: a renderer that
 * cannot load a font still has a page to draw.
 */
export function ensureMusicFont(): Promise<boolean> {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
      loadState = 'unavailable';
      return false;
    }

    // A host that already provides the family does so with its own copy; loading a second one
    // would be a second network request for the same bytes.
    if (familyIsAvailable() && glyphsAreReal()) {
      markReady();
      return true;
    }

    loadState = 'loading';

    try {
      const url = configuredUrl ?? (await bundledFontUrl());

      if (!url) {
        loadState = 'unavailable';
        return false;
      }

      const face = new FontFace(MUSIC_FONT_FAMILY, `url(${url}) format('woff2')`);
      await face.load();
      document.fonts.add(face);

      if (glyphsAreReal()) {
        markReady();
        return true;
      }
      loadState = 'unavailable';
      return false;
    } catch {
      loadState = 'unavailable';
      return false;
    }
  })();

  return loadPromise;
}

/**
 * The copy of Bravura bundled with this package.
 *
 * Imported lazily so that a build which never renders — a Node import for the model classes,
 * say — does not pull a 300 KB font into its graph, and so that a bundler that cannot resolve
 * the asset degrades to the hand-drawn glyphs instead of failing the build.
 */
async function bundledFontUrl(): Promise<string | undefined> {
  try {
    const asset = await import('@fontsource/bravura/files/bravura-latin-400-normal.woff2?url');
    return asset.default;
  } catch {
    return undefined;
  }
}

/** Every glyph the renderer draws, for the harness page that shows what the font supplies. */
export const MUSIC_FONT_GLYPHS = SMUFL;
