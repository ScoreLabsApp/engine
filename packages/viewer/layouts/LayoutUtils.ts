import {
  Clef,
  CourtesyAccidentalContext,
  CourtesyAccidentalMode,
  KeySignature,
  Measure,
  TimeSignature,
  isSymbolicTimeSignature,
  keySignatureAccidentalCount,
  timeSignatureNumerator,
} from '../models/types';
import {
  bassClefDrawnWidth,
  clefGlyph,
  trebleClefDrawnWidth,
} from '../rendering/glyphs/ClefGlyphs';
import { keySignatureCancelCount } from '../rendering/glyphs/SignatureGlyphs';
import { SMUFL, smuflAdvanceSpaces } from '../rendering/glyphs/smufl';
import { isMusicFontReady } from '../rendering/musicFont';
import { LayoutConfig, TextStyle } from './LayoutConfig';

/**
 * Calculates the width of a clef symbol based on configuration.
 */
/**
 * Where a clef change at a barline inside a system goes, measured from the bar it takes effect
 * in: the clef first, then the barline after it.
 *
 * Gould (*Behind Bars*, clefs) puts a clef that takes effect at the start of a bar *before*
 * the barline, at the end of the bar before — it prepares the reader for what follows the
 * line. It used to be drawn after the barline, where it looked like the bar's first event.
 * The bar's header reserves `midSystemClefReserve` for it: the clef is drawn a little past the boundary, the barline is drawn just after the
 * clef, and the first note keeps its usual distance from the barline.
 */
export function midSystemClefOffsets(
  clef: Clef,
  config: LayoutConfig,
): { clefX: number; barlineX: number } {
  const ls = config.staffLineSpacing;
  const CLEF_SIDE_PADDING = 1.1;
  const glyph = (getClefWidth(clef, config) - CLEF_SIDE_PADDING * ls) * MID_SYSTEM_CLEF_SCALE;
  const clefX = ls * 0.4;

  return { clefX, barlineX: clefX + glyph + ls * 0.5 };
}

/**
 * What a bar opening with a clef change inside a system reserves at its head: the clef, and
 * now the barline after it and the usual air between that barline and the first note.
 */
export function midSystemClefReserve(config: LayoutConfig): number {
  return config.midMeasureClefWidth + config.staffLineSpacing * 1.2;
}

/** A clef change inside a system is drawn smaller than the one that opens it. */
export const MID_SYSTEM_CLEF_SCALE = 0.8;

export function getClefWidth(clef: Clef, config: LayoutConfig): number {
  const ls = config.staffLineSpacing;

  // Reserved from the same measurements the glyph is drawn from, so the two cannot drift —
  // they used to be two independent copies of the scale arithmetic, with different nominal
  // path widths in each.
  const CLEF_SIDE_PADDING = 1.1;

  // Where the font draws the clef, its own advance is the measurement that cannot drift.
  if (isMusicFontReady()) {
    const mapped = clefGlyph(clef);

    if (mapped) return (smuflAdvanceSpaces(mapped.glyph) + CLEF_SIDE_PADDING) * ls;
  }

  if (
    clef === Clef.Treble ||
    clef === Clef.Treble8vaBassa ||
    clef === Clef.Treble8vaAlta ||
    clef === Clef.Treble15maAlta ||
    clef === Clef.FrenchViolin
  ) {
    return trebleClefDrawnWidth(ls, config.trebleClefScale) + CLEF_SIDE_PADDING * ls;
  } else if (
    clef === Clef.Bass ||
    clef === Clef.Bass8vaBassa ||
    clef === Clef.Bass8vaAlta ||
    clef === Clef.Bass15maBassa
  ) {
    return bassClefDrawnWidth(ls, config.bassClefScale) + CLEF_SIDE_PADDING * 0.5 * ls;
  } else if (
    clef === Clef.Alto ||
    clef === Clef.Tenor ||
    clef === Clef.Soprano ||
    clef === Clef.MezzoSoprano ||
    clef === Clef.Baritone
  ) {
    return ls * 3.2;
  } else {
    return ls * 2.0;
  }
}

/**
 * Calculates the width of a key signature based on number of accidentals.
 */
/**
 * The gap between a system's final barline and the courtesy signature drawn after it.
 *
 * Shared, because two places have to agree about it: the pass that reserves the width and the
 * one that positions the glyphs inside it. They did not — the reserved width was the glyphs
 * alone while the position added this gap on top — so the last accidental of a courtesy key
 * signature was drawn past the end of the staff lines.
 */
export function courtesySignatureGap(config: LayoutConfig): number {
  return config.staffLineSpacing * 1.0;
}

/**
 * How wide the printed numerator of a time signature is, in pixels.
 *
 * From the music font's own advances: a SMuFL time-signature digit advances 1.88 staff spaces
 * and the `+` of an additive meter 2.0. A plain meter therefore needs about two spaces and
 * fits the width every signature is given; `2+2+3` needs nearly ten, and used to be squeezed
 * to a third of its width to fit the same slot, which left it barely legible.
 */
export function timeSignatureNumeralWidth(
  timeSignature: TimeSignature,
  staffLineSpacing: number,
): number {
  const DIGIT_ADVANCE = 1.88;
  const PLUS_ADVANCE = 2.0;

  const numerator = timeSignatureNumerator(timeSignature);
  let spaces = 0;

  for (const ch of numerator) {
    spaces += ch === '+' ? PLUS_ADVANCE : DIGIT_ADVANCE;
  }

  if (timeSignature.alternating) {
    const altDigits = Math.max(
      String(timeSignature.alternating.beats).length,
      String(timeSignature.alternating.beatType).length,
    );
    spaces += 0.6 + altDigits * DIGIT_ADVANCE;
  }

  return spaces * staffLineSpacing;
}

/**
 * How much room a key signature needs.
 *
 * `key` is a number of fifths or the signature itself: the number names every traditional one
 * exactly, and only a non-traditional signature has to pass the object.
 */
export function getKeySignatureWidth(
  key: number | KeySignature,
  config: LayoutConfig,
  clef?: Clef,
  scaleFactor: number = 1.0,
  /** The key being left behind, so the cancelling naturals get room too. */
  cancelKey: number | KeySignature = 0,
): number {
  if (clef === Clef.Percussion || clef === Clef.Tab) return 0;

  const cancelCount = keySignatureCancelCount(cancelKey, key);
  const count = keySignatureAccidentalCount(key);
  if (count === 0 && cancelCount === 0) return 0;

  const step = config.staffLineSpacing * 0.9;
  // One slot per accidental drawn, plus the gap between a cancellation and the new signature.
  const slots = count + cancelCount;
  const gap = cancelCount > 0 && count > 0 ? config.staffLineSpacing * 0.35 : 0;

  return ((slots - 1) * step + config.staffLineSpacing * 0.8 + gap) * scaleFactor;
}

// Singleton measurement context
let measurementCtx: CanvasRenderingContext2D | null = null;

function getMeasurementContext(): CanvasRenderingContext2D {
  if (measurementCtx) return measurementCtx;
  const canvas = document.createElement('canvas');
  measurementCtx = canvas.getContext('2d');
  if (!measurementCtx) {
    throw new Error('Could not create canvas measurement context');
  }
  return measurementCtx;
}

/**
 * Generates a CSS font string from a TextStyle and music font preference.
 */
export function getFontString(
  style: {
    fontFamily: string;
    fontSize: number;
    fontWeight: 'normal' | 'bold';
    fontStyle: 'normal' | 'italic';
  },
  musicFont: 'Standard' | 'Leland' | 'Jazz',
): string {
  const fontFamily = musicFont === 'Jazz' ? '"Patrick Hand", cursive' : style.fontFamily;
  return `${style.fontWeight} ${style.fontStyle} ${style.fontSize}px ${fontFamily}`;
}

/**
 * Measures the width of a text string using a temporary canvas.
 */
/** The font lyrics are drawn in — the one the layout has to measure them in. */
export function lyricFontOf(config: LayoutConfig): string {
  const style = config.lyricsStyle;
  const family = config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : style.fontFamily;
  return `${style.fontWeight} ${style.fontSize}px ${family}`;
}

const measureTextCache = new Map<string, Map<string, number>>();
let measureTextCacheEntries = 0;
const MAX_MEASURE_TEXT_CACHE_ENTRIES = 8192;
let fontsListenerAttached = false;

export function measureText(text: string, font: string): number {
  if (!text) return 0;

  const fontsReady =
    typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded';

  if (fontsReady) {
    if (
      !fontsListenerAttached &&
      typeof document !== 'undefined' &&
      document.fonts?.addEventListener
    ) {
      fontsListenerAttached = true;
      document.fonts.addEventListener('loadingdone', () => {
        measureTextCache.clear();
        measureTextCacheEntries = 0;
      });
    }

    const byText = measureTextCache.get(font);
    const cached = byText?.get(text);
    if (cached !== undefined) return cached;
  }

  const ctx = getMeasurementContext();
  ctx.font = font;
  const width = ctx.measureText(text).width;

  if (fontsReady) {
    if (measureTextCacheEntries >= MAX_MEASURE_TEXT_CACHE_ENTRIES) {
      measureTextCache.clear();
      measureTextCacheEntries = 0;
    }

    let byText = measureTextCache.get(font);

    if (!byText) {
      byText = new Map();
      measureTextCache.set(font, byText);
    }
    byText.set(text, width);
    measureTextCacheEntries++;
  }

  return width;
}

/**
 * The text styles for instrument names and bar numbers.
 *
 * Both were fixed pixel sizes baked into the renderer, which meant they did not scale with
 * the staff and could not be configured. They are optional on `LayoutConfig` so a config
 * persisted before they existed still resolves, hence the fallbacks here — `resolveLayoutConfig`
 * has already scaled whichever one it found.
 */
export function partNameStyle(config: LayoutConfig): TextStyle {
  return (
    config.partNameStyle ?? {
      fontFamily: 'Georgia, serif',
      fontSize: (14 / 12) * config.staffLineSpacing,
      fontWeight: 'normal',
      fontStyle: 'italic',
    }
  );
}

/**
 * Where the row of pedal marks sits, in staff spaces below the middle line, and how tall the
 * lettered sign is.
 *
 * Shared because two passes have to agree about it: `drawPedalLevel` places the row, and
 * `calculateStaffSystemLayout` reserves the legroom for it. They did not — the reserve was a
 * flat thirteen spaces, written when the row sat much lower — and the gap between every system
 * carrying a pedal was five staff spaces wider than the music in it.
 *
 * Two and a half spaces under the staff is close enough to read as belonging to it (Gould
 * p. 187), and it is a starting point: the row moves down from there to clear the notes.
 */
export const PEDAL_IDEAL_SPACES = 4.5;

/**
 * Where the row of instructions above a staff sits, in staff spaces above its top line, and
 * how tall a line of it is.
 *
 * Shared for the same reason the pedal row's numbers are: `drawStaffTexts` places the row and
 * `calculateExtents` reserves the room for it. Until it did, an instruction on the lower staff
 * of a piano part — `sempre pp e senza sordino` under the right hand of Op. 27 — was set in a
 * gap that had been measured as though nothing were there, straight through the triplets of
 * the staff above.
 *
 * Three spaces of clear air, which is about where the reference engravings set `marcato` and
 * `dolce` under Mozart's right hand. It was five, and since the room has to be reserved
 * wherever the row might go, those two spaces were being taken out of every system carrying
 * an instruction — enough on K545 to cost the page a system.
 */
export const STAFF_TEXT_IDEAL_SPACES = 3;

/** A worded line (`cresc. - - -`): its depth, and its clearance from the ink it is set past. */
export const BRACKET_LINE_HEIGHT_SPACES = 1.6;
export const BRACKET_LINE_PAD_SPACES = 0.6;
export const STAFF_TEXT_HEIGHT_SPACES = 1.5;

/** A chord symbol's font size, in staff spaces: near the lyrics' two. */
export const CHORD_SYMBOL_SPACES = 1.8;
/** The height the line of chord symbols takes above the staff, in staff spaces. */
export const CHORD_SYMBOL_ROW_SPACES = 2.2;
export const PEDAL_SIGN_SPACES = 2.2;

/**
 * The clear paper between the music and the top of the pedal sign, in staff spaces.
 *
 * Half a space is the right minimum for small marks stacking on one another; it is not enough
 * under a sign two and a quarter spaces tall and as ornate as `Ped.`, which reads as touching
 * the accidentals of a low note long before it overlaps them — on Op. 27 the sharp on the bass
 * G♯ pointed straight into it. Nothing stacks outside the pedalling, so the air costs only the
 * system's own legroom, and the reserve below counts it.
 */
export const PEDAL_CLEARANCE_SPACES = 1;

/**
 * Whether a system prints its instrument names down the left.
 *
 * A name is there to tell one staff from another. A solo piece has nothing to tell apart, so
 * every engraved solo edition leaves it off — and printing it costs more than the ink: the
 * first system is indented past the label, which on an A4 piano page is enough width to lose
 * a bar off the end of the line. `everywhere` is an explicit request and is always honoured.
 */
export function partNamesVisible(visiblePartCount: number, config: LayoutConfig): boolean {
  if (config.partNameDisplay === 'never') return false;
  if (config.partNameDisplay === 'everywhere') return true;

  return visiblePartCount > 1;
}

/**
 * Whether systems after the first name their staves, abbreviated.
 *
 * Gould: every system after the first carries short names, or a reader of a ten-staff page
 * has nothing to tell its three clarinets apart by. `firstSystem`, the old default, left
 * every later system of an opera score unlabelled; `auto` does what the book does.
 */
export function namesOnLaterSystems(visiblePartCount: number, config: LayoutConfig): boolean {
  if (config.partNameDisplay === 'everywhere') return true;
  return config.partNameDisplay === 'auto' && visiblePartCount > 1;
}

export function measureNumberStyle(config: LayoutConfig): TextStyle {
  return (
    config.measureNumberStyle ?? {
      fontFamily: 'sans-serif',
      // A bar number is read across the page at arm's length, not peered at: Gould asks for
      // one that is legible on its own, and a digit one staff space tall was smaller than the
      // accidentals beside it.
      fontSize: config.staffLineSpacing * 1.25,
      fontWeight: 'normal',
      fontStyle: 'italic',
    }
  );
}

/**
 * How wide the time signature's own ink is, in pixels — not the slot reserved around it.
 *
 * A time signature is drawn *centred* on the x it is given, unlike a key signature, which runs
 * rightward from its x. So a caller placing one after a mid-system barline has to know the
 * width to leave room for: handing the glyph the gap alone puts its left half back over the
 * barline, which is what a changing meter used to collide with.
 */
export function timeSignatureDrawnWidth(timeSignature: TimeSignature, ls: number): number {
  if (isSymbolicTimeSignature(timeSignature)) {
    const glyph = timeSignature.symbol === 'cut' ? SMUFL.timeSigCutCommon : SMUFL.timeSigCommon;

    // The hand-drawn C is cut to the same two-space height, and measures about 1.8 spaces
    // across its own path — close enough that one number serves both when the font is absent.
    return isMusicFontReady() ? smuflAdvanceSpaces(glyph) * ls : ls * 1.8;
  }

  return timeSignatureNumeralWidth(timeSignature, ls);
}

/**
 * Ticks per quarter note for onset quantization. 13,440 is divisible by:
 * 2, 3, 4, 5, 6, 7, 8, 12, 16, 24, 32, 64 (all standard subdivisions and tuplets up to septuplets).
 */
export const ONSET_TICKS_PER_QUARTER = 13440;

/**
 * Snap floating-point onsets to a clean musical tick grid so that tuplets (e.g. 6 eighth-note
 * triplets = 1.9999999999999998) cleanly align with integer and rational beat onsets (2.0).
 */
export function quantizeOnset(onset: number): number {
  return Math.round(onset * ONSET_TICKS_PER_QUARTER) / ONSET_TICKS_PER_QUARTER;
}

/**
 * Closer than this in time, in quarters, two voices' onsets are one moment written inexactly:
 * it is shorter than a 256th, the shortest value anyone writes.
 */
export const SAME_MOMENT_QUARTERS = 1 / 64;

const snappers = new WeakMap<Measure, (onset: number) => number>();

/** How many parts of a quarter an onset's position needs: 1 for a beat, 2 for a quaver, … */
function onsetDenominator(onset: number): number {
  const ticks = Math.round(onset * ONSET_TICKS_PER_QUARTER);
  let a = Math.abs(ticks);
  let b = ONSET_TICKS_PER_QUARTER;
  while (b) [a, b] = [b, a % b];
  return ONSET_TICKS_PER_QUARTER / (a || ONSET_TICKS_PER_QUARTER);
}

/**
 * The onset of a bar's column, for an onset as its voice adds it up.
 *
 * A file whose durations do not add up puts one beat a hair either side of itself in each
 * voice: the library's Moonlight Sonata writes its triplets as a semiquaver, a 64th and a 256th,
 * so beat three fell at 1.9948, 1.9974 and 2 in three voices, and each was given a column and a
 * note's worth of room. Onsets of *different* voices closer than a 256th are one moment, set at
 * the simplest of them; two onsets of one voice are never merged, since that voice really does
 * play twice in that time.
 */
export function onsetSnapper(measure: Measure): (onset: number) => number {
  const cached = snappers.get(measure);
  if (cached) return cached;

  const snap = columnSnapper([measure]);
  snappers.set(measure, snap);
  return snap;
}

/**
 * Snap a bar's onsets with every staff of its column in view, and keep that for each of them:
 * the columns are shared across the system, so the right hand's beat a hair before the left
 * hand's was two columns as surely as two voices' on one staff. The layout calls this once per
 * bar before anything is measured.
 */
export function registerColumnOnsets(measures: readonly Measure[]): void {
  const snap = columnSnapper(measures);
  for (const m of measures) snappers.set(m, snap);
}

function columnSnapper(measures: readonly Measure[]): (onset: number) => number {
  const entries: { onset: number; voice: number }[] = [];

  for (let m = 0; m < measures.length; m++) {
    const voices = measures[m].voices;

    for (let v = 0; v < voices.length; v++) {
      const voice = voices[v];
      const voiceId = (m << 4) | v;
      let onset = 0;

      for (let i = 0; i < voice.length; i++) {
        entries.push({ onset: quantizeOnset(onset), voice: voiceId });
        onset += voice[i].getDurationValue();
      }
      entries.push({ onset: quantizeOnset(onset), voice: voiceId });
    }
  }

  if (entries.length <= 1) return quantizeOnset;
  entries.sort((a, b) => a.onset - b.onset);

  const canonical = new Map<number, number>();
  let clusterStart = 0;
  let clusterHasDistinct = false;

  const close = (end: number) => {
    if (!clusterHasDistinct) return;

    let target = entries[clusterStart].onset;
    let targetDenom = onsetDenominator(target);
    let prevOnset = target;

    for (let i = clusterStart + 1; i < end; i++) {
      const o = entries[i].onset;
      if (o === prevOnset) continue;
      prevOnset = o;
      const d = onsetDenominator(o);

      if (d < targetDenom) {
        target = o;
        targetDenom = d;
      }
    }

    const byVoice = new Map<number, number[]>();

    for (let i = clusterStart; i < end; i++) {
      const e = entries[i];
      let list = byVoice.get(e.voice);

      if (!list) {
        list = [];
        byVoice.set(e.voice, list);
      }
      list.push(e.onset);
    }

    // Each voice's onset nearest the moment joins it — if it is near enough, and no other
    // onset of that voice stands between: a 256th in the voice is a note of its own.
    const moved = new Map<number, number>();
    const kept = new Set<number>();

    for (const onsets of byVoice.values()) {
      let nearest = onsets[0];
      let nearestDist = Math.abs(nearest - target);

      for (let i = 1; i < onsets.length; i++) {
        const d = Math.abs(onsets[i] - target);

        if (d < nearestDist) {
          nearest = onsets[i];
          nearestDist = d;
        }
      }

      let between = false;

      for (let i = 0; i < onsets.length; i++) {
        const o = onsets[i];

        if (o !== nearest && (o - nearest) * (o - target) < 0) {
          between = true;
          break;
        }
      }

      const joins = nearest !== target && nearestDist < SAME_MOMENT_QUARTERS && !between;

      for (let i = 0; i < onsets.length; i++) {
        const o = onsets[i];
        if (o !== nearest || !joins) kept.add(o);
      }
      if (joins) moved.set(nearest, target);
    }
    // The map is by onset, so a value another voice keeps stays where it is for all of them.
    moved.forEach((to, from) => {
      if (!kept.has(from)) canonical.set(from, to);
    });
  };

  for (let i = 1; i < entries.length; i++) {
    const prev = entries[i - 1].onset;
    const curr = entries[i].onset;

    if (curr - prev >= SAME_MOMENT_QUARTERS) {
      close(i);
      clusterStart = i;
      clusterHasDistinct = false;
    } else if (curr !== prev) {
      clusterHasDistinct = true;
    }
  }
  close(entries.length);

  if (canonical.size === 0) return quantizeOnset;

  return (onset: number) => {
    const q = quantizeOnset(onset);
    return canonical.get(q) ?? q;
  };
}

const keySignatureChangesCache = new WeakMap<
  readonly { keySignature?: KeySignature }[],
  { idx: number; key: KeySignature }[]
>();

/**
 * The key signature in force at a bar: its own, or the last one written before it.
 *
 * Which accidentals a bar prints depends on it, and so therefore does how much room they need.
 * The passes that estimate a bar's width to break lines see one bar at a time, so they cannot
 * read it off the bar alone — a key stated in bar 1 governs bar 40.
 */
export function keySignatureAt(
  measures: readonly { keySignature?: KeySignature }[],
  measureIndex: number,
  fallback?: KeySignature,
): KeySignature | undefined {
  let changes = keySignatureChangesCache.get(measures);

  if (changes === undefined) {
    changes = [];
    for (let i = 0; i < measures.length; i++) {
      const key = measures[i]?.keySignature;
      if (key) changes.push({ idx: i, key });
    }
    keySignatureChangesCache.set(measures, changes);
  }

  if (changes.length === 0) return fallback;

  const limit = Math.min(measureIndex, measures.length - 1);

  for (let i = changes.length - 1; i >= 0; i--) {
    if (changes[i].idx <= limit) return changes[i].key;
  }
  return fallback;
}

/**
 * What a bar needs to know about the bar before it to print courtesy accidentals (`RUL-A1`),
 * or nothing when the score prints none.
 *
 * Every pass that decides a bar's accidentals — the width estimates as well as the layout —
 * has to ask the same question, or room is reserved for signs that are never drawn.
 */
export function courtesyContextAt(
  measures: readonly Measure[],
  measureIndex: number,
  fallbackKey: KeySignature | undefined,
  config: { courtesyAccidentals?: CourtesyAccidentalMode },
  isMovementStart: boolean = false,
): CourtesyAccidentalContext | undefined {
  const mode = config.courtesyAccidentals ?? 'none';
  if (mode === 'none') return undefined;

  const previous = measureIndex > 0 && !isMovementStart ? measures[measureIndex - 1] : undefined;

  return {
    mode,
    previous: previous
      ? { measure: previous, keySignature: keySignatureAt(measures, measureIndex - 1, fallbackKey) }
      : undefined,
  };
}
