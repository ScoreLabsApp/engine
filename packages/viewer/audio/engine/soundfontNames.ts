/**
 * Which General MIDI soundfont instrument stands in for each of our presets.
 *
 * Keyed by the preset's string value rather than the enum, and free of imports,
 * so the script that mirrors the soundfont locally can read the same table the
 * player uses instead of keeping its own copy in step by hand.
 */
export const SOUNDFONT_NAMES: Record<string, string> = {
  piano: 'acoustic_grand_piano',
  harpsichord: 'harpsichord',
  'electric-piano': 'electric_piano_1',
  organ: 'church_organ',
  celesta: 'celesta',
  // FluidR3_GM's solo violin/viola/cello patches are thin, single-cycle loops that
  // sound reedy/accordion-like; `string_ensemble_1` has authentic bowed-string tone
  // and is differentiated per instrument via formant EQ in `instrumentProfiles.ts`.
  violin: 'string_ensemble_1',
  viola: 'string_ensemble_1',
  cello: 'string_ensemble_1',
  'double-bass': 'contrabass',
  harp: 'orchestral_harp',
  ukulele: 'acoustic_guitar_nylon',
  mandolin: 'acoustic_guitar_nylon',
  banjo: 'banjo',
  flute: 'flute',
  piccolo: 'piccolo',
  recorder: 'recorder',
  oboe: 'oboe',
  clarinet: 'clarinet',
  'bass-clarinet': 'clarinet',
  bassoon: 'bassoon',
  'alto-sax': 'alto_sax',
  'tenor-sax': 'tenor_sax',
  'baritone-sax': 'baritone_sax',
  trumpet: 'trumpet',
  'french-horn': 'french_horn',
  trombone: 'trombone',
  tuba: 'tuba',
  guitar: 'acoustic_guitar_nylon',
  'electric-guitar': 'electric_guitar_clean',
  bass: 'acoustic_bass',
  timpani: 'timpani',
  xylophone: 'xylophone',
  marimba: 'marimba',
  vibraphone: 'vibraphone',
  glockenspiel: 'glockenspiel',
  accordion: 'accordion',
  harmonica: 'harmonica',
  'synth-lead': 'lead_1_square',
  'synth-pad': 'pad_1_new_age',
  soprano: 'choir_aahs',
  'mezzo-soprano': 'choir_aahs',
  alto: 'choir_aahs',
  tenor: 'choir_aahs',
  'baritone-voice': 'choir_aahs',
  'bass-voice': 'choir_aahs',
  voice: 'choir_aahs',
};

/** What an unrecognised instrument falls back to. */
export const DEFAULT_SOUNDFONT_NAME = 'acoustic_grand_piano';

/** Bowed string presets that switch to the orchestral ensemble patch for multi-player sections. */
const SECTION_STRING_SOUNDS = new Set<string>(['violin', 'viola', 'cello']);

/** Extra GM patches used contextually (e.g. orchestral string sections, pizzicato). */
const CONTEXTUAL_SOUNDFONT_NAMES: string[] = ['string_ensemble_1', 'pizzicato_strings'];

/** Every distinct soundfont file the app can ask for, for mirroring and preloading. */
export const ALL_SOUNDFONT_NAMES: string[] = Array.from(
  new Set([
    DEFAULT_SOUNDFONT_NAME,
    ...Object.values(SOUNDFONT_NAMES),
    ...CONTEXTUAL_SOUNDFONT_NAMES,
  ]),
).sort();

const PLURAL_STRING_SECTION_RE =
  /\b(violins|violini|violinen|violons|violas|viole|bratschen|altos|cellos|celli|violoncellos|violoncelli|violoncelles|strings|archi|streicher|cordes|cuerdas|cordes)\b/i;

/**
 * True when a bowed string part represents an orchestral section rather than a
 * solo player — either because its printed name is plural (`Violins 1`, `Viole`,
 * `Violoncellos`) or because it sits inside a full orchestral score.
 */
export function isOrchestralStringSection(
  sound: string | undefined,
  partName?: string,
  ensembleSpace?: string,
): boolean {
  if (!sound || !SECTION_STRING_SOUNDS.has(sound)) return false;
  if (ensembleSpace === 'orchestral') return true;
  if (partName && PLURAL_STRING_SECTION_RE.test(partName)) return true;
  return false;
}

/**
 * Per-soundfont loudness calibration in dB (measured across each FluidR3_GM
 * instrument's natural tessitura against a -34.5 dBFS RMS reference).
 *
 * Raw GM soundfonts vary by >7 dB between instruments (e.g., FluidR3 `clarinet`
 * measures +7.2 dB hotter than `string_ensemble_1`), which makes single woodwinds
 * overpower entire string sections at identical written dynamics. Normalizing
 * each bank here establishes a consistent `mf` baseline before orchestral
 * section weighting or mixer faders are applied.
 */
export const SOUNDFONT_GAIN_DB: Record<string, number> = {
  clarinet: -4.0,
  tuba: -3.5,
  alto_sax: -3.2,
  trombone: -3.0,
  recorder: -2.8,
  tenor_sax: -2.8,
  piccolo: -2.6,
  electric_piano_1: -2.5,
  french_horn: -2.0,
  flute: -1.8,
  acoustic_bass: -1.6,
  bassoon: -1.5,
  church_organ: -1.5,
  oboe: -1.1,
  lead_1_square: -0.9,
  acoustic_guitar_nylon: -0.8,
  contrabass: -0.2,
  harpsichord: -0.2,
  pizzicato_strings: 0.8,
  trumpet: 1.0,
  orchestral_harp: 1.2,
  accordion: 1.3,
  acoustic_grand_piano: 1.5,
  celesta: 1.5,
  glockenspiel: 1.5,
  harmonica: 1.8,
  marimba: 1.8,
  timpani: 2.0,
  pad_1_new_age: 2.5,
  vibraphone: 2.5,
  xylophone: 2.5,
  string_ensemble_1: 3.0,
  choir_aahs: 3.0,
};

/** Linear gain multiplier for a soundfont bank's loudness calibration. */
export function soundfontGainFor(instrumentName: string): number {
  const db = SOUNDFONT_GAIN_DB[instrumentName] ?? 0;
  return Math.pow(10, db / 20);
}

/** The soundfont instrument to load for a preset, by its `sound` value. */
export function soundfontNameFor(
  sound: string | undefined,
  options?: { section?: boolean },
): string {
  if (options?.section && sound && SECTION_STRING_SOUNDS.has(sound)) {
    return 'string_ensemble_1';
  }
  return (sound && SOUNDFONT_NAMES[sound]) || DEFAULT_SOUNDFONT_NAME;
}
