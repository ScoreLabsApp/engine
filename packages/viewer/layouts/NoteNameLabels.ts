import { NoteSet } from '../models/NoteSet';
import { Clef, NoteNameStyle, NoteheadShape, spelledNoteName } from '../models/types';

/**
 * Geometry of note names printed above or below the notes (`noteNamePlacement`), shared by the
 * layout — which has to reserve the room — and the renderer, which draws into it. The two used
 * to disagree about lyrics for exactly this reason, so the numbers live in one place.
 *
 * A name sits outside the staff, never across its lines: text laid over five lines is hard to
 * read, which is the whole point of printing it. A note beyond the staff takes its name with it,
 * clear of its own ledger lines and stem.
 */

/** Height of one printed name, in staff spaces. */
export const NOTE_NAME_LINE_SPACES = 1.25;

/** Air between a name and the staff or ink it clears, in staff spaces. */
export const NOTE_NAME_GAP_SPACES = 0.5;

/**
 * Where the row of names starts, in staff spaces beyond the outer staff line.
 *
 * A full space out, so the notes that sit just outside the staff — a D under the treble staff,
 * a G over it — do not each push their own name a little further and leave the row ragged.
 * Only what reaches further than that (ledger notes, a stem on that side) drops its name out
 * of the row.
 */
export const NOTE_NAME_ROW_SPACES = 1;

/** The printed name's font. */
export function noteNameFont(staffLineSpacing: number): string {
  return `600 ${staffLineSpacing * 1.05}px system-ui, -apple-system, "Segoe UI", sans-serif`;
}

/**
 * The names printed beside a note set, top to bottom — one per pitch of a chord.
 *
 * Unlike a name *inside* a notehead, this one has room for its accidental, so it names the
 * pitch as it sounds in the key (`Fa♯` in G major) rather than the bare letter.
 *
 * Nothing is named that has no pitch to name: rests, slash heads, hidden heads, and anything on
 * a percussion or tab staff, whose vertical position is not a pitch. Grace notes are left out
 * too — a name per ornament buries the melody it decorates.
 */
export function noteNameLines(noteSet: NoteSet, clef: Clef, style: NoteNameStyle): string[] {
  if (noteSet.isRest || clef === Clef.Percussion || clef === Clef.Tab) return [];

  return noteSet.notes
    .filter(
      (n) =>
        n.pitch && !n.isGrace && n.notehead !== NoteheadShape.Slash && !n.noteheadDisplay?.hidden,
    )
    .sort((a, b) => b.pitch!.midiNumber - a.pitch!.midiNumber)
    .map((n) => spelledNoteName(n.pitch!.step, n.pitch!.alter, style));
}
