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
  violin: 'violin',
  viola: 'viola',
  cello: 'cello',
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

/** Every distinct soundfont file the app can ask for, for mirroring and preloading. */
export const ALL_SOUNDFONT_NAMES: string[] = Array.from(
  new Set([DEFAULT_SOUNDFONT_NAME, ...Object.values(SOUNDFONT_NAMES)]),
).sort();

/** The soundfont instrument to load for a preset, by its `sound` value. */
export function soundfontNameFor(sound: string | undefined): string {
  return (sound && SOUNDFONT_NAMES[sound]) || DEFAULT_SOUNDFONT_NAME;
}
