/** @deprecated Use `enharmonicPitchClassName` with the reader's `NoteNameStyle`. */
export const KEY_NAMES = [
  'C',
  'C♯/D♭',
  'D',
  'D♯/E♭',
  'E',
  'F',
  'F♯/G♭',
  'G',
  'G♯/A♭',
  'A',
  'A♯/B♭',
  'B',
];

/** @deprecated Use `enharmonicPitchClassName` with the reader's `NoteNameStyle`. */
export const SOLFEGE_NAMES = [
  'Do',
  'Do♯/Re♭',
  'Re',
  'Re♯/Mi♭',
  'Mi',
  'Fa',
  'Fa♯/Sol♭',
  'Sol',
  'Sol♯/La♭',
  'La',
  'La♯/Si♭',
  'Si',
];

/**
 * Names indexed by diatonic step (0=C … 6=B), for labelling a notehead.
 *
 * Deliberately not `KEY_NAMES`/`SOLFEGE_NAMES`: those are chromatic and carry
 * both spellings of a black key ("C♯/D♭"), which is right for a key picker and
 * wrong inside a notehead. A note knows how it is spelled, so a D♭ should read
 * "D" with a flat beside it — the accidental is already drawn.
 */
/** @deprecated Use `stepName` with the reader's `NoteNameStyle`. */
export const STEP_LETTER_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** @deprecated Use `stepName` with the reader's `NoteNameStyle`. */
export const STEP_SOLFEGE_NAMES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];

export const SEMITONE_TO_FIFTHS: Record<number, number> = {
  0: 0,
  1: 7,
  2: 2,
  3: -3,
  4: 4,
  5: -1,
  6: 6,
  7: 1,
  8: -4,
  9: 3,
  10: -2,
  11: 5,
};

export const URL_PARAMS = {
  SCORE: 'score',
  MUSIC_XML: 'musicXml',
  EDIT: 'edit',
  MODE: 'mode',
  SUBMISSION_UUID: 'submissionUuid',
  WATERFALL: 'waterfall',
  LANGUAGE: 'language',
  THEME: 'theme',
  PAGELESS: 'pageless',
  STRIP_MODE: 'stripMode',
  /** The reader's `NoteNameStyle`, from their profile. */
  NOTE_NAME_STYLE: 'noteNameStyle',
  DEBUG: 'debug',
  IS_ADMIN: 'isAdmin',
  SHOW_PLAY_BUTTON: 'showPlayButton',
  API_URL: 'apiUrl',
  TEST_MODE: 'testMode',
  PALETTE_POSITION: 'palettePosition',
} as const;

export const GENRE_KEYS = [
  'classical',
  'baroque',
  'romantic',
  'renaissance',
  'impressionism',
  'modern',
  'folk',
  'religious',
  'jazz',
  'pop_rock',
  'film_game',
  'ragtime',
  'catalan',
  'christmas',
  'kids',
  'sardana',
] as const;

export type GenreKey = (typeof GENRE_KEYS)[number];

export function isGenreKey(key: string): key is GenreKey {
  return GENRE_KEYS.includes(key as GenreKey);
}
