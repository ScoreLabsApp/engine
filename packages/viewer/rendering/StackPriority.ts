/**
 * The vertical order of everything that attaches to a note or a staff.
 *
 * This is the one statement in the codebase of what goes outside what. Before it, the order was
 * whatever the draw sequence happened to be: `ARTICULATION_PRIORITY` and `ELEMENT_PRIORITY` in
 * `NoteRenderer` ranked the marks *within* a note and came out right, and between categories
 * there was no rule at all — a slur was outside an articulation because `drawStaffConnections`
 * ran after `drawNoteSet`, not because anything said so.
 *
 * Ranks run outward from the staff, and one scale covers both sides: a category that only ever
 * appears below the staff (figured bass, lyrics, analysis, pedal) simply never competes with the
 * above-only ones (tempo, roadmap, rehearsal marks, voltas). Numbers are spaced so a new
 * category can be slotted between two without renumbering.
 *
 * Order follows Elaine Gould, *Behind Bars*, with two departures she does not cover:
 *
 * - **Chord symbols** are a lead-sheet convention rather than an engraving rule. They sit
 *   outside the dynamics, which belong to the notes, and inside the words.
 * - **Note names** are a teaching aid. They sit just outside the note's own marks, so each
 *   stays next to the note it names, and everything that spans notes stacks outside them.
 * - **Harmonic analysis** is an analytic convention. It goes outermost below the staff except
 *   for the pedal, under the figures and the words it comments on.
 */
export type StackCategory =
  /** Noteheads, stems, beams, ledger lines, rests — what everything else stacks on. */
  | 'note'
  | 'fingering'
  | 'articulation'
  | 'ornament'
  | 'bowing'
  /** Harmonic circles, bends, single vibrato marks. */
  | 'technical'
  | 'fermata'
  /**
   * A note's printed name, for beginner scores. Outside the marks that belong to the note
   * itself, inside the curves and everything after them — a slur or a dynamic reads as
   * belonging to the passage, the name to the one note.
   */
  | 'noteName'
  /** A line between two noteheads: it lives at their level, not outside it. */
  | 'glissando'
  | 'tie'
  | 'slur'
  /** The bracket and its number. */
  | 'tuplet'
  /** Figured bass — below the staff only. */
  | 'figuredBass'
  | 'ottava'
  /** Dynamic letters and the hairpins that join them: one instruction on one level. */
  | 'dynamic'
  | 'chordSymbol'
  /** Instructions and technique labels: "sul pont.", "let ring", percussion sticking. */
  | 'words'
  /** Lyric verses — below the staff only. */
  | 'lyric'
  /** Roman-numeral analysis — below the staff only. */
  | 'analysis'
  | 'tempo'
  | 'roadmap'
  | 'rehearsal'
  /** Bar numbers — above the staff, outside the marks a conductor reads with them. */
  | 'measureNumber'
  /** Pedal lines — below the staff only, and outermost there. */
  | 'pedal'
  /** Repeat endings — outermost sign of all. */
  | 'volta';

/** How far out each category belongs, counting from the staff. */
export const STACK_PRIORITY: Record<StackCategory, number> = {
  note: 0,
  fingering: 10,
  articulation: 20,
  ornament: 30,
  bowing: 35,
  technical: 38,
  fermata: 40,
  noteName: 42,
  glissando: 45,
  tie: 50,
  slur: 55,
  tuplet: 60,
  figuredBass: 65,
  ottava: 70,
  dynamic: 80,
  chordSymbol: 90,
  words: 100,
  lyric: 105,
  analysis: 108,
  tempo: 110,
  roadmap: 115,
  rehearsal: 120,
  measureNumber: 122,
  pedal: 125,
  volta: 130,
};

export const stackRank = (category: StackCategory): number => STACK_PRIORITY[category];
