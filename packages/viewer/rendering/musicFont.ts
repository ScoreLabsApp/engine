import {
  SMUFL,
  SmuflFontFamily,
  getActiveMusicFontFamily,
  resetSmuflAdvanceCache,
  setActiveMusicFontFamily,
  setSmuflMeasurementsTrusted,
} from './glyphs/smufl';

export type MusicFontStyle = 'Standard' | 'Leland' | 'Jazz';

export function musicFontFamilyFor(style: MusicFontStyle = 'Standard'): SmuflFontFamily {
  if (style === 'Jazz') return 'Petaluma';
  if (style === 'Leland') return 'Leland';

  return 'Bravura';
}

/** Set by `configureMusicFont`; otherwise the copy bundled with this package is used for Bravura. */
let configuredUrl: string | undefined;

const familyLoadStates = new Map<SmuflFontFamily, 'idle' | 'loading' | 'ready' | 'unavailable'>();
const familyLoadPromises = new Map<SmuflFontFamily, Promise<boolean>>();

/**
 * Point the loader at a different copy of the default (Bravura) font.
 */
export function configureMusicFont(url: string | undefined): void {
  configuredUrl = url;
  familyLoadStates.clear();
  familyLoadPromises.clear();
  setActiveMusicFontFamily('Bravura');
  setSmuflMeasurementsTrusted(false);
  resetSmuflAdvanceCache();
}

/** Whether the active (or requested) SMuFL music font is loaded and real. */
export function isMusicFontReady(style?: MusicFontStyle): boolean {
  const family = style ? musicFontFamilyFor(style) : getActiveMusicFontFamily();

  return familyLoadStates.get(family) === 'ready';
}

function familyIsAvailable(family: SmuflFontFamily): boolean {
  if (typeof document === 'undefined' || !document.fonts) return false;
  try {
    return document.fonts.check(`16px "${family}"`);
  } catch {
    return false;
  }
}

function glyphsAreReal(family: SmuflFontFamily): boolean {
  if (typeof document === 'undefined') return false;

  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return false;

    ctx.font = `100px "${family}"`;
    const noteheadBlack = '\uE0A4';
    const { width } = ctx.measureText(noteheadBlack);

    return width > 18 && width < 44;
  } catch {
    return false;
  }
}

function markFamilyReady(family: SmuflFontFamily): void {
  familyLoadStates.set(family, 'ready');
  setActiveMusicFontFamily(family);
  resetSmuflAdvanceCache();
  setSmuflMeasurementsTrusted(true);
}

function basePrefix(): string {
  return (
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'
  ).replace(/\/$/, '');
}

async function fontSourceFor(
  family: SmuflFontFamily,
): Promise<{ url: string; format: 'woff2' | 'opentype' } | undefined> {
  if (family === 'Petaluma') {
    return { url: `${basePrefix()}/fonts/Petaluma.woff2`, format: 'woff2' };
  }

  if (family === 'Leland') {
    return { url: `${basePrefix()}/fonts/Leland.otf`, format: 'opentype' };
  }

  const url = configuredUrl ?? (await bundledBravuraUrl());

  return url ? { url, format: 'woff2' } : undefined;
}

async function loadFamily(family: SmuflFontFamily): Promise<boolean> {
  if (familyLoadStates.get(family) === 'ready') {
    setActiveMusicFontFamily(family);
    setSmuflMeasurementsTrusted(true);

    return true;
  }

  const existing = familyLoadPromises.get(family);

  if (existing) {
    const ok = await existing;

    if (ok) {
      setActiveMusicFontFamily(family);
      setSmuflMeasurementsTrusted(true);
    }

    return ok;
  }

  const promise = (async () => {
    if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
      familyLoadStates.set(family, 'unavailable');

      return false;
    }

    if (familyIsAvailable(family) && glyphsAreReal(family)) {
      markFamilyReady(family);

      return true;
    }

    familyLoadStates.set(family, 'loading');

    try {
      const src = await fontSourceFor(family);

      if (!src) {
        familyLoadStates.set(family, 'unavailable');

        return false;
      }

      const face = new FontFace(family, `url(${src.url}) format('${src.format}')`);
      await face.load();
      document.fonts.add(face);

      if (glyphsAreReal(family)) {
        markFamilyReady(family);

        return true;
      }
      familyLoadStates.set(family, 'unavailable');

      return false;
    } catch {
      familyLoadStates.set(family, 'unavailable');

      return false;
    }
  })();

  familyLoadPromises.set(family, promise);

  return promise;
}

/**
 * Ensures the requested SMuFL music font is loaded and set active.
 * Falls back to Bravura if Petaluma or Leland fails to load.
 */
export async function ensureMusicFont(style: MusicFontStyle = 'Standard'): Promise<boolean> {
  const target = musicFontFamilyFor(style);
  const loaded = await loadFamily(target);

  if (loaded) {
    setActiveMusicFontFamily(target);
    setSmuflMeasurementsTrusted(true);

    return true;
  }

  if (target !== 'Bravura') {
    const fallback = await loadFamily('Bravura');

    if (fallback) {
      setActiveMusicFontFamily('Bravura');
      setSmuflMeasurementsTrusted(true);

      return true;
    }
  }

  return false;
}

async function bundledBravuraUrl(): Promise<string | undefined> {
  try {
    const asset = await import('@fontsource/bravura/files/bravura-latin-400-normal.woff2?url');

    return asset.default;
  } catch {
    return undefined;
  }
}

/** Every glyph the renderer draws, for the harness page that shows what the font supplies. */
export const MUSIC_FONT_GLYPHS = SMUFL;
