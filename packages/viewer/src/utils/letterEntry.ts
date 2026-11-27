import { KeySignature, keySignatureAlters } from '@scorelabs/core';

import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { NoteSelection } from '../hooks/types';
import { getEffectiveClefAt } from './measureClipboard';

const LETTERS = 'CDEFGAB';

/**
 * The pitch a typed letter stands for, placed by octave against `reference`.
 *
 * `nearest` picks the octave that lands closest on the staff — never more than a fourth
 * away, since seven steps split three either side — which is how MuseScore, Dorico and
 * Sibelius place a typed letter after the previous note. `above` picks the first one higher
 * than the reference, for stacking a chord upwards from its top note. The octave is chosen
 * on the letter alone, so a key's sharps and flats never tip it over.
 */
export function pitchForLetter(
  letter: string,
  reference: Pitch,
  mode: 'nearest' | 'above' = 'nearest',
  keySignature?: KeySignature,
): Pitch {
  const name = letter.toUpperCase();
  const step = LETTERS.indexOf(name);
  const ref = reference.getAbsoluteDiatonicStep();
  const octave =
    mode === 'nearest' ? Math.round((ref - step) / 7) : Math.floor((ref - step) / 7) + 1;

  // The letter means the note as the key has it: F in G major is F sharp, and asking for
  // F natural is what the accidental keys are for.
  return Pitch.fromNoteName(name, octave).withAlter(
    keySignatureAlters(keySignature).get(step) ?? 0,
  );
}

/**
 * What a typed letter at `sel` is measured against: the last pitched note before it in the
 * same voice, else the note being replaced, else the middle line of the staff's clef — so
 * the first note typed into an empty bass staff lands in the bass, not on ledger lines.
 */
export function letterEntryReference(score: Score, sel: NoteSelection): Pitch {
  const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
  const vIdx = sel.voiceIndex || 0;

  if (staff) {
    for (let m = sel.measureIndex; m >= 0; m--) {
      const voice = staff.measures[m]?.getVoice(vIdx) || [];
      const from = m === sel.measureIndex ? sel.noteIndex - 1 : voice.length - 1;

      for (let n = from; n >= 0; n--) {
        const ns = voice[n];
        if (!ns.isRest && ns.pitch) return ns.pitch;
      }
    }

    const current = staff.measures[sel.measureIndex]?.getVoice(vIdx)?.[sel.noteIndex];
    if (current && !current.isRest && current.pitch) return current.pitch;
  }

  const clef = getEffectiveClefAt(score, sel.partIndex, sel.staffIndex, sel.measureIndex);

  return Pitch.fromStaffPosition(clef, 0);
}

/** The highest pitch of a chord, which a stacked letter is placed above. */
export function topPitch(ns: NoteSet): Pitch | undefined {
  return ns.notes.reduce<Pitch | undefined>(
    (top, n) => (n.pitch && (!top || n.pitch.midiNumber > top.midiNumber) ? n.pitch : top),
    undefined,
  );
}

/**
 * The note a Shift+letter should stack onto. Entry moves the cursor on to the next slot, so
 * straight after typing a note the cursor sits on a rest; the chord being built is the note
 * just before it, as it is in MuseScore. Anywhere else it is the note under the cursor.
 */
export function chordEntryTarget(score: Score, sel: NoteSelection): NoteSelection | null {
  const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
  const vIdx = sel.voiceIndex || 0;
  const here = staff?.measures[sel.measureIndex]?.getVoice(vIdx)?.[sel.noteIndex];
  if (!staff || !here) return null;
  if (!here.isRest) return sel;

  const prevVoice =
    sel.measureIndex > 0 ? staff.measures[sel.measureIndex - 1]?.getVoice(vIdx) : undefined;
  const prev: NoteSelection | null =
    sel.noteIndex > 0
      ? { ...sel, noteIndex: sel.noteIndex - 1 }
      : prevVoice && prevVoice.length > 0
        ? {
            ...sel,
            measureIndex: sel.measureIndex - 1,
            noteIndex: prevVoice.length - 1,
          }
        : null;
  const prevNote = prev && staff.measures[prev.measureIndex]?.getVoice(vIdx)?.[prev.noteIndex];

  return prev && prevNote && !prevNote.isRest ? { ...prev, pitchIndex: undefined } : null;
}
