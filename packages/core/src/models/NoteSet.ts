import { Slide } from '../types/Slide.js';
import { Tuning } from '../types/Tuning.js';
import { Note, NoteJSON } from './Note.js';
import { Pitch } from './Pitch.js';
import { midisToChordFrets } from './TabPosition.js';
import {
  Accidental,
  AccidentalDisplay,
  Arpeggio,
  Articulation,
  BeamFan,
  BeamLevels,
  BeamOverride,
  Bend,
  Bowing,
  BracketLine,
  Duration,
  Dynamic,
  FermataShape,
  FretboardDiagram,
  Glissando,
  GraceNote,
  Hairpin,
  Harmonic,
  HarmonicType,
  Lyric,
  NoteheadDisplay,
  NoteheadShape,
  Ornament,
  OrnamentDetails,
  Ottava,
  Pedal,
  RestDisplay,
  Slur,
  SlurControlOffsets,
  StemDirection,
  TieSpan,
  TremoloSpan,
  Tuplet,
} from './types.js';

export class NoteSet {
  constructor(public readonly notes: Note[]) {
    if (notes.length === 0) {
      throw new Error('NoteSet must have at least one note');
    }
  }

  get duration(): Duration {
    return this.notes[0].duration;
  }

  get isDotted(): boolean {
    return this.notes[0].isDotted;
  }

  get dotCount(): number {
    return this.notes[0].dotCount;
  }

  get isRest(): boolean {
    return this.notes[0].isRest;
  }

  get beamGroup(): number | undefined {
    return this.notes[0].beamGroup;
  }

  get homeStaffIndex(): number | undefined {
    return this.notes[0].homeStaffIndex;
  }

  get crossStaff(): 'up' | 'down' | undefined {
    return this.notes[0]?.crossStaff;
  }

  get bracketLine(): BracketLine | undefined {
    return this.notes[0].bracketLine;
  }

  withBracketLine(bracketLine?: BracketLine): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withBracketLine(bracketLine)));
  }

  /** See `Note.secondaryBeamBreak`. */
  get secondaryBeamBreak(): boolean {
    return !!this.notes[0]?.secondaryBeamBreak;
  }

  withSecondaryBeamBreak(secondaryBeamBreak?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withSecondaryBeamBreak(secondaryBeamBreak)));
  }

  get beamFan(): BeamFan | undefined {
    return this.notes[0].beamFan;
  }

  withBeamFan(beamFan?: BeamFan): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withBeamFan(beamFan)));
  }

  get stemlet(): boolean {
    return !!this.notes[0]?.stemlet;
  }

  withStemlet(stemlet?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withStemlet(stemlet)));
  }

  get frenchBeam(): boolean {
    return !!this.notes[0]?.frenchBeam;
  }

  withFrenchBeam(frenchBeam?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withFrenchBeam(frenchBeam)));
  }

  get nestedTuplets(): Tuplet[] | undefined {
    return this.notes[0]?.nestedTuplets;
  }

  withNestedTuplets(nestedTuplets?: Tuplet[]): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withNestedTuplets(nestedTuplets)));
  }

  get crossBarlineBeam(): 'start' | 'stop' | boolean | undefined {
    return this.notes[0]?.crossBarlineBeam;
  }

  withCrossBarlineBeam(crossBarlineBeam?: 'start' | 'stop' | boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withCrossBarlineBeam(crossBarlineBeam)));
  }

  get beamLevels(): BeamLevels | undefined {
    return this.notes[0].beamLevels;
  }

  get tuplet(): Tuplet | undefined {
    return this.notes[0].tuplet;
  }

  getDurationValue(): number {
    return this.notes[0].getDurationValue();
  }

  isBeamable(): boolean {
    return this.notes[0].isBeamable();
  }

  withDuration(duration: Duration, dotCount: number = 0): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withDuration(duration, dotCount)));
  }

  withBeamGroup(group?: number): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withBeamGroup(group)));
  }

  withHomeStaffIndex(homeStaffIndex?: number): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withHomeStaffIndex(homeStaffIndex)));
  }

  withCrossStaff(crossStaff?: 'up' | 'down'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withCrossStaff(crossStaff)));
  }

  withNotes(notes: Note[]): NoteSet {
    return new NoteSet(notes);
  }

  withLyrics(lyrics: Lyric[]): NoteSet {
    const newNotes = [...this.notes];

    if (newNotes.length > 0) {
      newNotes[0] = newNotes[0].withLyrics(lyrics);
    }
    return new NoteSet(newNotes);
  }

  withTuplet(tuplet?: Tuplet): NoteSet {
    const newNotes = [...this.notes];
    newNotes.forEach((n, i) => {
      newNotes[i] = n.withTuplet(tuplet);
    });
    return new NoteSet(newNotes);
  }

  withPitch(pitch: Pitch, pitchIndex?: number): NoteSet {
    const newNotes = [...this.notes];
    const targetIdx =
      pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < newNotes.length ? pitchIndex : 0;

    if (newNotes.length > 0) {
      newNotes[targetIdx] = newNotes[targetIdx].withPitch(pitch);
    }
    return new NoteSet(newNotes);
  }

  withAccidental(accidental?: Accidental, pitchIndex?: number): NoteSet {
    const newNotes = [...this.notes];
    const targetIdx =
      pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < newNotes.length ? pitchIndex : 0;

    if (newNotes.length > 0) {
      newNotes[targetIdx] = newNotes[targetIdx].withAccidental(accidental);
    }
    return new NoteSet(newNotes);
  }

  /** See `Note.applyAccidental`: sets the accidental *and* respells the pitch. */
  applyAccidental(accidental?: Accidental, pitchIndex?: number): NoteSet {
    const newNotes = [...this.notes];
    const targetIdx =
      pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < newNotes.length ? pitchIndex : 0;

    if (newNotes.length > 0) {
      newNotes[targetIdx] = newNotes[targetIdx].applyAccidental(accidental);
    }
    return new NoteSet(newNotes);
  }

  withRest(isRest: boolean): NoteSet {
    if (isRest) {
      const first = this.notes[0];
      return new NoteSet([first.withRest(true)]);
    } else {
      return new NoteSet(this.notes.map((n) => n.withRest(false)));
    }
  }

  withIsGrace(isGrace: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withGrace(isGrace)));
  }

  ensureIsValid(): NoteSet {
    if (this.notes.length <= 1) {
      return this;
    }

    let primaryStemDirection: StemDirection | undefined;

    // First find if there is any explicit stem direction defined
    for (const note of this.notes) {
      if (note.stemDirection !== undefined) {
        primaryStemDirection = note.stemDirection;
        break;
      }
    }

    // Check if ALL notes have the exact same stem direction
    let hasConflict = false;

    for (const note of this.notes) {
      if (note.stemDirection !== primaryStemDirection) {
        hasConflict = true;
        break;
      }
    }

    // If any note has a different stem direction (including undefined), enforce the primary one
    if (hasConflict && primaryStemDirection !== undefined) {
      return new NoteSet(this.notes.map((n) => n.withStemDirection(primaryStemDirection)));
    }

    return this;
  }

  withGrace(isGrace: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withGrace(isGrace)));
  }

  withGraceDetails(grace?: GraceNote): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withGraceDetails(grace)));
  }

  withCue(isCue: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withCue(isCue)));
  }

  withAccidentalDisplay(accidentalDisplay?: AccidentalDisplay, pitchIndex?: number): NoteSet {
    const newNotes = [...this.notes];
    const targetIdx =
      pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < newNotes.length ? pitchIndex : 0;

    if (newNotes.length > 0) {
      newNotes[targetIdx] = newNotes[targetIdx].withAccidentalDisplay(accidentalDisplay);
    }
    return new NoteSet(newNotes);
  }

  toggleEnharmonic(pitchIndex?: number): NoteSet {
    const newNotes = [...this.notes];
    const targetIdx =
      pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < newNotes.length ? pitchIndex : 0;

    if (newNotes.length > 0) {
      newNotes[targetIdx] = newNotes[targetIdx].toggleEnharmonic();
    }
    return new NoteSet(newNotes);
  }

  transpose(semitones: number, pitchIndex?: number, diatonicSteps?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].transpose(semitones, diatonicSteps);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.transpose(semitones, diatonicSteps)));
  }

  transposeOctave(octaves: number, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].transposeOctave(octaves);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.transposeOctave(octaves)));
  }

  transposeDiatonic(steps: number, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].transposeDiatonic(steps);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.transposeDiatonic(steps)));
  }

  withChord(chord?: string): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withChord(chord)));
  }

  withTab(
    fret: number,
    string: number,
    pitchIndex?: number,
    tuning?: Tuning,
    capo: number = 0,
  ): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].withTab(fret, string, tuning, capo);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.withTab(fret, string, tuning, capo)));
  }

  /**
   * Re-derive every note's tab position from its pitch. Chords are assigned as a group so
   * two voices never land on the same string.
   */
  withTabFromPitch(
    tuning: Tuning,
    capo: number = 0,
    preferredFret?: number,
    onlyMissing: boolean = false,
  ): NoteSet {
    // Leaving placed notes alone is what lets a player move a note to a different string
    // and have that choice survive; only notes with no position yet get one.
    if (onlyMissing && this.notes.every((n) => n.isRest || n.fret !== undefined)) return this;
    const sounding = this.notes.map((n) => (n.isRest ? null : (n.pitch?.midiNumber ?? null)));
    const playable = sounding.filter((m): m is number => m !== null);
    if (playable.length === 0) return this;

    const positions = midisToChordFrets(tuning, playable, { capo, preferredFret });
    let next = 0;

    return new NoteSet(
      this.notes.map((note, i) => {
        if (sounding[i] === null) return note;
        const position = positions[next++];
        return position ? note.withTab(position.fret, position.string) : note.withoutTab();
      }),
    );
  }

  /** The lowest fret used in this set, for keeping the next note in the same position. */
  get lowestFret(): number | undefined {
    const frets = this.notes
      .map((n) => n.fret)
      .filter((f): f is number => f !== undefined && f > 0);
    return frets.length > 0 ? Math.min(...frets) : undefined;
  }

  withSlide(slide?: Slide): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withSlide(slide)));
  }

  withLetRing(letRing?: 'start' | 'stop' | 'single'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withLetRing(letRing)));
  }

  withTapping(tapping?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withTapping(tapping)));
  }

  withDeadNote(deadNote?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withDeadNote(deadNote)));
  }

  withTremoloPicking(slashes?: number): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withTremoloPicking(slashes)));
  }

  withRake(rake?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withRake(rake)));
  }

  /** Drop every tab position in this set, leaving pitches untouched. */
  withoutTab(): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withoutTab()));
  }

  withTie(tie: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withTie(tie)));
  }

  withSlur(slur?: Slur): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withSlur(slur)));
  }

  withSlurs(slurs: Slur[]): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withSlurs(slurs)));
  }

  withArticulation(articulation?: Articulation): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withArticulation(articulation)));
  }

  withFermataShape(fermataShape?: FermataShape): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withFermataShape(fermataShape)));
  }

  withOrnament(ornament?: Ornament): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withOrnament(ornament)));
  }

  get ornamentDetails(): OrnamentDetails | undefined {
    return this.notes[0].ornamentDetails;
  }

  withOrnamentDetails(ornamentDetails?: OrnamentDetails): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withOrnamentDetails(ornamentDetails)));
  }

  withDynamic(dynamic?: Dynamic): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withDynamic(dynamic)));
  }

  withDynamicPlacement(placement?: 'above' | 'below'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withDynamicPlacement(placement)));
  }

  withHairpin(hairpin?: Hairpin): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withHairpin(hairpin)));
  }

  withGlissando(glissando?: Glissando): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withGlissando(glissando)));
  }

  withArpeggio(arpeggio?: Arpeggio): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withArpeggio(arpeggio)));
  }

  withOttava(ottava?: Ottava): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withOttava(ottava)));
  }

  withPedal(pedal?: Pedal): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withPedal(pedal)));
  }

  /**
   * Compound string artificial harmonic (*Behind Bars* pp. 416–422):
   * - Stopped base pitch (normal notehead)
   * - Touched node a perfect 4th (`'4th'`, +5 semitones / +3 diatonic steps) or perfect 5th
   *   (`'5th'`, +7 semitones / +4 diatonic steps) above, with a hollow diamond notehead
   * - Optional cue-sized parenthesized sounding pitch (+24 semitones for 4th, +19 for 5th).
   */
  withArtificialHarmonic(interval: '4th' | '5th', includeSoundingCue = true): NoteSet {
    if (this.isRest || !this.notes[0]?.pitch) return this;
    const baseNote = this.notes[0]
      .withNotehead(NoteheadShape.Normal)
      .withHarmonic({ type: HarmonicType.Artificial });
    const basePitch = baseNote.pitch!;
    const nodePitch = interval === '4th' ? basePitch.transpose(5, 3) : basePitch.transpose(7, 4);
    const nodeNote = new Note(baseNote.duration, nodePitch, false, baseNote.dotCount)
      .withNotehead(NoteheadShape.Diamond)
      .withHarmonic({ type: HarmonicType.Artificial });

    if (!includeSoundingCue) {
      return new NoteSet([baseNote, nodeNote]);
    }

    const soundingPitch =
      interval === '4th' ? basePitch.transpose(24, 14) : basePitch.transpose(19, 11);
    const soundingCueNote = new Note(baseNote.duration, soundingPitch, false, baseNote.dotCount)
      .withCue(true)
      .withNoteheadDisplay({ parenthesized: true });

    return new NoteSet([baseNote, nodeNote, soundingCueNote]);
  }

  withColor(color?: string, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].withColor(color);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.withColor(color)));
  }

  get laissezVibrer(): boolean | undefined {
    return this.notes[0].laissezVibrer;
  }

  withLaissezVibrer(laissezVibrer?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withLaissezVibrer(laissezVibrer)));
  }

  get romanNumeral(): string | undefined {
    return this.notes[0].romanNumeral;
  }

  /** Analysis belongs to the sounding chord, so it lives on the first note. */
  withRomanNumeral(romanNumeral?: string): NoteSet {
    const newNotes = [...this.notes];
    newNotes[0] = newNotes[0].withRomanNumeral(romanNumeral);
    return new NoteSet(newNotes);
  }

  get sticking(): 'L' | 'R' | undefined {
    return this.notes[0].sticking;
  }

  withSticking(sticking?: 'L' | 'R'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withSticking(sticking)));
  }

  get tremoloSpan(): TremoloSpan | undefined {
    return this.notes[0].tremoloSpan;
  }

  withTremoloSpan(tremoloSpan?: TremoloSpan): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withTremoloSpan(tremoloSpan)));
  }

  get figuredBass(): string[] | undefined {
    return this.notes[0].figuredBass;
  }

  /** Figures belong to the sounding bass, which is the note set as a whole. */
  withFiguredBass(figuredBass?: string[]): NoteSet {
    const newNotes = [...this.notes];
    newNotes[0] = newNotes[0].withFiguredBass(figuredBass);
    return new NoteSet(newNotes);
  }

  get noteheadDisplay(): NoteheadDisplay | undefined {
    return this.notes[0].noteheadDisplay;
  }

  /** Applies to every note of a chord, so a parenthesized chord reads as one unit. */
  withNoteheadDisplay(noteheadDisplay?: NoteheadDisplay): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withNoteheadDisplay(noteheadDisplay)));
  }

  withNotehead(notehead?: NoteheadShape, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].withNotehead(notehead);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.withNotehead(notehead)));
  }

  withBowing(bowing?: Bowing, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].withBowing(bowing);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.withBowing(bowing)));
  }

  withFingering(fingering?: number, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      newNotes[pitchIndex] = newNotes[pitchIndex].withFingering(fingering);
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => n.withFingering(fingering)));
  }

  withHammerOn(type?: 'start' | 'stop'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withHammerOn(type)));
  }

  withPullOff(type?: 'start' | 'stop'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withPullOff(type)));
  }

  withPalmMute(type?: 'start' | 'stop' | 'single'): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withPalmMute(type)));
  }

  withStringCircled(isStringCircled?: boolean): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withStringCircled(isStringCircled)));
  }

  withStemDirection(dir?: StemDirection): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withStemDirection(dir)));
  }

  withLyric(lyric?: Lyric): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withLyric(lyric)));
  }

  withHarmonic(harmonic?: Harmonic, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      const n = newNotes[pitchIndex];
      newNotes[pitchIndex] = n.withHarmonic ? n.withHarmonic(harmonic) : n;
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => (n.withHarmonic ? n.withHarmonic(harmonic) : n)));
  }

  withBend(bend?: Bend, pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      const n = newNotes[pitchIndex];
      newNotes[pitchIndex] = n.withBend ? n.withBend(bend) : n;
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => (n.withBend ? n.withBend(bend) : n)));
  }

  withVibrato(vibrato?: 'start' | 'stop' | 'single', pitchIndex?: number): NoteSet {
    if (pitchIndex !== undefined && pitchIndex >= 0 && pitchIndex < this.notes.length) {
      const newNotes = [...this.notes];
      const n = newNotes[pitchIndex];
      newNotes[pitchIndex] = n.withVibrato ? n.withVibrato(vibrato) : n;
      return new NoteSet(newNotes);
    }
    return new NoteSet(this.notes.map((n) => (n.withVibrato ? n.withVibrato(vibrato) : n)));
  }

  withStaffText(text?: string): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withStaffText(text)));
  }

  withFretboardDiagram(diagram?: FretboardDiagram): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withFretboardDiagram(diagram)));
  }

  get pitch(): Pitch | undefined {
    return this.notes[0].pitch;
  }

  get accidental(): Accidental | undefined {
    return this.notes[0].accidental;
  }

  get accidentalDisplay(): AccidentalDisplay | undefined {
    return this.notes[0].accidentalDisplay;
  }

  get tie(): boolean | undefined {
    return this.notes[0].tie;
  }

  get slur(): Slur | undefined {
    return this.notes[0].slur;
  }

  get tieSpans(): TieSpan[] {
    return this.notes[0].tieSpans || [];
  }

  get slurs(): Slur[] {
    return this.notes[0].slurs;
  }

  get grace(): GraceNote | undefined {
    return this.notes[0].grace;
  }

  get isGrace(): boolean {
    return this.notes[0].isGrace || !!this.notes[0].grace;
  }

  get isCue(): boolean {
    return !!this.notes[0].isCue;
  }

  get restDisplay(): RestDisplay | undefined {
    return this.notes[0].restDisplay;
  }

  get articulations(): Articulation[] | undefined {
    return this.notes[0].articulations;
  }

  get articulation(): Articulation | undefined {
    return this.notes[0].articulation;
  }

  get ornament(): Ornament | undefined {
    return this.notes[0].ornament;
  }

  get dynamic(): Dynamic | undefined {
    return this.notes[0].dynamic;
  }

  get dynamicPlacement(): 'above' | 'below' | undefined {
    return this.notes[0].dynamicPlacement;
  }

  get hairpin(): Hairpin | undefined {
    return this.notes[0].hairpin;
  }

  get glissando(): Glissando | undefined {
    return this.notes[0].glissando;
  }

  get arpeggio(): Arpeggio | undefined {
    return this.notes[0].arpeggio;
  }

  get ottava(): Ottava | undefined {
    return this.notes[0].ottava;
  }

  get pedal(): Pedal | undefined {
    return this.notes[0].pedal;
  }

  get notehead(): NoteheadShape | undefined {
    return this.notes[0].notehead;
  }

  get color(): string | undefined {
    return this.notes[0].color;
  }

  get fret(): number | undefined {
    return this.notes[0].fret;
  }

  get string(): number | undefined {
    return this.notes[0].string;
  }

  get bowing(): Bowing | undefined {
    return this.notes[0].bowing;
  }

  get fingering(): number | undefined {
    return this.notes[0].fingering;
  }

  get allLyrics(): Lyric[] {
    return this.notes[0].allLyrics;
  }

  get lyrics(): Lyric[] | undefined {
    return this.notes[0].lyrics;
  }

  get lyric(): Lyric | undefined {
    return this.notes[0].lyric;
  }

  get chord(): string | undefined {
    return this.notes[0].chord;
  }

  get fretboardDiagram(): FretboardDiagram | undefined {
    return this.notes[0].fretboardDiagram;
  }

  get staffTextPlacement(): 'above' | 'below' | undefined {
    return this.notes[0].staffTextPlacement;
  }

  get staffText(): string | undefined {
    return this.notes[0].staffText;
  }

  get hammerOn(): 'start' | 'stop' | undefined {
    return this.notes[0].hammerOn;
  }

  get pullOff(): 'start' | 'stop' | undefined {
    return this.notes[0].pullOff;
  }

  get palmMute(): 'start' | 'stop' | 'single' | undefined {
    return this.notes[0].palmMute;
  }

  get isStringCircled(): boolean | undefined {
    return this.notes[0].isStringCircled;
  }

  get stemDirection(): StemDirection | undefined {
    return this.notes[0].stemDirection;
  }

  get harmonic(): Harmonic | undefined {
    return this.notes[0].harmonic;
  }

  get unpitched(): number | undefined {
    return this.notes[0].unpitched;
  }

  get bend(): Bend | undefined {
    return this.notes[0].bend;
  }

  get vibrato(): 'start' | 'stop' | 'single' | undefined {
    return this.notes[0].vibrato;
  }

  get beamOverride(): BeamOverride | undefined {
    return this.notes[0]?.beamOverride;
  }

  withBeamOverride(beamOverride?: BeamOverride): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withBeamOverride(beamOverride)));
  }

  get stemLengthDelta(): number | undefined {
    return this.notes[0]?.stemLengthDelta;
  }

  withStemLengthDelta(stemLengthDelta?: number): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withStemLengthDelta(stemLengthDelta)));
  }

  get markingOffsets(): Record<string, { dx: number; dy: number }> | undefined {
    return this.notes[0]?.markingOffsets;
  }

  withMarkingOffset(key: string, offset?: { dx: number; dy: number }): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withMarkingOffset(key, offset)));
  }

  withSlurBezierOffsets(slurNumber: number = 1, bezierOffsets?: SlurControlOffsets): NoteSet {
    return new NoteSet(this.notes.map((n) => n.withSlurBezierOffsets(slurNumber, bezierOffsets)));
  }

  withTieBezierOffsets(bezierOffsets?: SlurControlOffsets, pitchOrIndex?: number): NoteSet {
    return new NoteSet(
      this.notes.map((n, idx) =>
        pitchOrIndex === undefined || idx === pitchOrIndex || n.pitch?.midiNumber === pitchOrIndex
          ? n.withTieBezierOffsets(undefined, bezierOffsets)
          : n,
      ),
    );
  }

  resetEngraveOverrides(): NoteSet {
    return new NoteSet(this.notes.map((n) => n.resetEngraveOverrides()));
  }

  toJSON(): NoteSetJSON {
    return {
      notes: this.notes.map((n) => n.toJSON()),
    };
  }

  static fromJSON(data: Partial<NoteSetJSON> | NoteJSON | NoteJSON[]): NoteSet {
    if (!data) {
      console.warn('NoteSet.fromJSON: received null or undefined data');
      return new NoteSet([new Note(Duration.Quarter, undefined, true)]);
    }

    let notesArray: NoteJSON[];

    if ('notes' in data && Array.isArray((data as Partial<NoteSetJSON>).notes)) {
      notesArray = (data as Partial<NoteSetJSON>).notes as NoteJSON[];
    } else if (Array.isArray(data)) {
      notesArray = data;
    } else {
      // Treat it as a single NoteJSON
      notesArray = [data as NoteJSON];
    }

    return new NoteSet(
      notesArray.map((n) => {
        if (n instanceof Note) return n;
        return Note.fromJSON(n);
      }),
    );
  }
}

export interface NoteSetJSON {
  notes: NoteJSON[];
}
