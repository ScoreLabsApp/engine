import { Tuning } from '../types/Tuning.js';
import { Pitch } from './Pitch.js';
import { FretOptions, fretToPitch, midiToFret } from './TabPosition.js';
import { accidentalForAlter, alterForAccidental } from './accidentals.js';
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
  Clef,
  Duration,
  Dynamic,
  FermataShape,
  FretboardDiagram,
  Glissando,
  GraceNote,
  Hairpin,
  Harmonic,
  Lyric,
  NoteheadDisplay,
  NoteheadShape,
  Ornament,
  OrnamentDetails,
  Ottava,
  Pedal,
  Placement,
  RestDisplay,
  Slide,
  Slur,
  SlurControlOffsets,
  StemDirection,
  TieSpan,
  TremoloSpan,
  Tuplet,
  WhammyBarType,
  calculateDurationValue,
} from './types.js';

const EMPTY_LYRICS: Lyric[] = [];

export class Note {
  constructor(
    public readonly duration: Duration,
    public readonly pitch?: Pitch, // undefined for rests
    public readonly isRest: boolean = false,
    public readonly dotCount: number = 0,
    public readonly accidental?: Accidental,
    public readonly beamGroup?: number, // Group ID for beamed notes
    public readonly articulations: Articulation[] = [],
    public readonly dynamic?: Dynamic,
    public readonly tie?: boolean,
    public readonly slur?: Slur,
    public readonly tuplet?: Tuplet,
    public readonly hairpin?: Hairpin,
    public readonly isGrace: boolean = false,
    public readonly isCue: boolean = false,
    public readonly lyric?: Lyric,
    public readonly chord?: string,
    public readonly glissando?: Glissando,
    public readonly arpeggio?: Arpeggio,
    public readonly ottava?: Ottava,
    /** A line with the writer's own words over a passage; see `BracketLine`. */
    public readonly bracketLine?: BracketLine,
    public readonly pedal?: Pedal,
    public readonly ornament?: Ornament,
    public readonly fret?: number,
    public readonly string?: number,
    public readonly fretboardDiagram?: FretboardDiagram,
    public readonly lyrics?: Lyric[],
    public readonly staffText?: string,
    public readonly color?: string,
    public readonly notehead?: NoteheadShape,
    public readonly bowing?: Bowing,
    public readonly fingering?: number,
    public readonly stemDirection?: StemDirection,
    public readonly isStringCircled?: boolean,
    public readonly palmMute?: 'start' | 'stop' | 'single',
    public readonly hammerOn?: 'start' | 'stop',
    public readonly pullOff?: 'start' | 'stop',
    public readonly tieSpans: TieSpan[] = tie ? [{ placement: 'start', number: 1 }] : [],
    public readonly slurs: Slur[] = slur ? [slur] : [],
    public readonly beamLevels?: BeamLevels,
    /** Draws this note's beam group as a fan; see `BeamFan`. */
    public readonly beamFan?: BeamFan,
    public readonly grace?: GraceNote,
    public readonly accidentalDisplay?: AccidentalDisplay,
    public readonly restDisplay?: RestDisplay,
    public readonly ornamentDetails?: OrnamentDetails,
    /** Only read when `articulations` holds a fermata; see `FermataShape`. */
    public readonly fermataShape?: FermataShape,
    public readonly harmonic?: Harmonic,
    public readonly bend?: Bend,
    public readonly vibrato?: 'start' | 'stop' | 'single',
    public readonly placement?: Placement,
    public readonly slide?: Slide,
    public readonly letRing?: 'start' | 'stop' | 'single',
    public readonly tapping?: boolean,
    /** Muted "dead" note — the X in tab. Sounds as a damped click, not a pitch. */
    public readonly deadNote?: boolean,
    /** Tremolo picking: number of beam slashes through the stem (1-3). */
    public readonly tremoloPicking?: number,
    public readonly rake?: boolean,
    /**
     * General MIDI percussion number (35-81) for an unpitched note.
     *
     * A drum note carries two independent facts: where it is drawn and which
     * drum it is. `pitch` is the first — the staff position the notehead sits on
     * — and this is the second. Keeping them apart is what lets an imported kit
     * both render where the engraver put it and play the drum it names; the
     * importer used to overwrite `pitch` with this number, which made every
     * imported drum part draw below the staff and play as the wrong instrument.
     */
    public readonly unpitched?: number,
    /**
     * Parentheses, brackets or invisibility. Orthogonal to `notehead`, which
     * says what *shape* the head is — any shape can be any of these. See
     * `NoteheadDisplay`.
     */
    public readonly noteheadDisplay?: NoteheadDisplay,
    /**
     * Figured bass, as the stacked lines printed under the note — `['6', '4']`
     * for a six-four. Strings rather than numbers because a figure carries
     * accidentals and strokes as well as digits: `#`, `b6`, `4+`.
     */
    public readonly figuredBass?: string[],
    /** Two-note (fingered) tremolo — see `TremoloSpan`. */
    public readonly tremoloSpan?: TremoloSpan,
    /**
     * Laissez vibrer: a tie that starts and is never stopped, letting the note
     * ring on. `TieSpan` cannot express it — every span there needs a stop.
     */
    public readonly laissezVibrer?: boolean,
    /** Harmonic analysis printed under the staff, e.g. `V7` or `ii°6`. */
    public readonly romanNumeral?: string,
    /** Percussion sticking: which hand plays the note. */
    public readonly sticking?: 'L' | 'R',
    /**
     * Which side of the staff `staffText` is printed on.
     *
     * MusicXML says where a `<words>` direction belongs, and for a piano part it matters:
     * `marcato` beside the `f` under the right hand is read between the staves, not above
     * the system. Absent means above, which is where an instruction goes unless told.
     */
    public readonly staffTextPlacement?: 'above' | 'below',
    public readonly homeStaffIndex?: number,
    public readonly crossStaff?: 'up' | 'down',
    /**
     * Only the first beam carries on into this note: the secondary beams break here, to show
     * the beat inside a group that is beamed across it (`RUL-B1`). The layout breaks them at
     * the beat of its own accord; this is for the breaks a meter cannot predict — the quaver
     * pulse inside a bar of 6/8, or a phrase grouping the writer wants seen.
     */
    public readonly secondaryBeamBreak?: boolean,
    /**
     * A clef change printed just before this note, in force from here for every voice on the
     * staff. A clef at a barline is the bar's `clef`; this is the one MusicXML writes between
     * a bar's notes — the left hand of Für Elise moving to the treble for its last note of the
     * bar. Read as the bar's clef, it put the bar's low notes six ledger lines under a treble.
     */
    public readonly clefBefore?: Clef,
    /**
     * Which side of the note its fingering is written on, where the file says. Left to the
     * voice otherwise — the notehead side of a single voice, the outside of two.
     */
    public readonly fingeringPlacement?: 'above' | 'below',
    /**
     * Which side of its staff this note's dynamic is written on, where the writer chose one.
     * Unset, the staff decides: under a single staff, over a singer's, and on the shared line
     * between a keyboard's hands. Set, it overrides that — a left hand's own `p` written under
     * the bass staff rather than between the hands, where it would read as both hands'.
     */
    public readonly dynamicPlacement?: 'above' | 'below',
    /** Whammy-bar (vibrato-bar) gesture: dive, scoop, or dip. */
    public readonly whammyBar?: WhammyBarType,
    /** Graphical beam-slope and height override in staff spaces (`ENG-BEAM`). */
    public readonly beamOverride?: BeamOverride,
    /** Graphical stem-length adjustment in staff spaces (`ENG-BEAM`, +lengthen / -shorten). */
    public readonly stemLengthDelta?: number,
    /** Graphical `(dx, dy)` offsets in staff spaces for note-attached markings (`ENG-OFFSET`). */
    public readonly markingOffsets?: Record<string, { dx: number; dy: number }>,
    /** Whether a beamed rest carries a short stemlet extending from the beam (*Behind Bars* pp. 160–161). */
    public readonly stemlet?: boolean,
    /** Whether this beamed group uses French beaming where inner stems stop at the innermost beam (*Behind Bars* p. 19). */
    public readonly frenchBeam?: boolean,
    /** Outer / nested tuplet spans enclosing this note (*Behind Bars* pp. 203–208). */
    public readonly nestedTuplets?: Tuplet[],
    /** Cross-barline beam continuation across a measure boundary (*Behind Bars* pp. 161–163). */
    public readonly crossBarlineBeam?: 'start' | 'stop' | boolean,
  ) {}

  /**
   * Rebuild this note with some fields replaced. The constructor takes fifty-odd positional
   * arguments, so hand-writing each `withX` in full is how fields quietly get dropped;
   * everything added since goes through here instead.
   *
   * Passing `undefined` for a key leaves the existing value alone. To actually clear a
   * field, list its name in `clear`.
   */
  copyWith(overrides: NoteOverrides, clear: (keyof NoteOverrides)[] = []): Note {
    const cleared = new Set<string>(clear as string[]);

    const pick = <K extends keyof NoteOverrides>(key: K): NoteOverrides[K] => {
      if (cleared.has(key as string)) return undefined;
      const override = overrides[key];
      return (override === undefined ? this[key] : override) as NoteOverrides[K];
    };

    return new Note(
      pick('duration') as Duration,
      pick('pitch'),
      pick('isRest'),
      pick('dotCount'),
      pick('accidental'),
      pick('beamGroup'),
      pick('articulations'),
      pick('dynamic'),
      pick('tie'),
      pick('slur'),
      pick('tuplet'),
      pick('hairpin'),
      pick('isGrace'),
      pick('isCue'),
      pick('lyric'),
      pick('chord'),
      pick('glissando'),
      pick('arpeggio'),
      pick('ottava'),
      pick('bracketLine'),
      pick('pedal'),
      pick('ornament'),
      pick('fret'),
      pick('string'),
      pick('fretboardDiagram'),
      pick('lyrics'),
      pick('staffText'),
      pick('color'),
      pick('notehead'),
      pick('bowing'),
      pick('fingering'),
      pick('stemDirection'),
      pick('isStringCircled'),
      pick('palmMute'),
      pick('hammerOn'),
      pick('pullOff'),
      pick('tieSpans'),
      pick('slurs'),
      pick('beamLevels'),
      pick('beamFan'),
      pick('grace'),
      pick('accidentalDisplay'),
      pick('restDisplay'),
      pick('ornamentDetails'),
      pick('fermataShape'),
      pick('harmonic'),
      pick('bend'),
      pick('vibrato'),
      pick('placement'),
      pick('slide'),
      pick('letRing'),
      pick('tapping'),
      pick('deadNote'),
      pick('tremoloPicking'),
      pick('rake'),
      pick('unpitched'),
      pick('noteheadDisplay'),
      pick('figuredBass'),
      pick('tremoloSpan'),
      pick('laissezVibrer'),
      pick('romanNumeral'),
      pick('sticking'),
      pick('staffTextPlacement'),
      pick('homeStaffIndex'),
      pick('crossStaff'),
      pick('secondaryBeamBreak'),
      pick('clefBefore'),
      pick('fingeringPlacement'),
      pick('dynamicPlacement'),
      pick('whammyBar'),
      pick('beamOverride'),
      pick('stemLengthDelta'),
      pick('markingOffsets'),
      pick('stemlet'),
      pick('frenchBeam'),
      pick('nestedTuplets'),
      pick('crossBarlineBeam'),
    );
  }

  /**
   * `copyWith`, but an explicit `undefined` *clears* the field instead of being
   * ignored.
   *
   * This is the contract the `withX(value?)` methods have always had — callers
   * pass `undefined` to remove an accidental, a dynamic, an ornament — and it is
   * the opposite of `copyWith`, where `undefined` means "leave alone". Routing
   * those methods through here keeps their behaviour identical while letting
   * `copyWith` carry every field the old positional `new Note(...)` calls used to
   * drop off the end.
   */
  private setFields(overrides: NoteOverrides): Note {
    const clear = (Object.keys(overrides) as (keyof NoteOverrides)[]).filter(
      (key) => overrides[key] === undefined,
    );
    return this.copyWith(overrides, clear);
  }

  get isDotted(): boolean {
    return this.dotCount > 0;
  }

  /**
   * Get all lyrics as standardized objects.
   *
   * A stored lyric may be the bare word rather than an object — that is how they were
   * written before a syllable could carry a hyphen or an extender, and scores saved then are
   * still read now. It was passed through as it stood, so every consumer asked a string for
   * its `.text` and got nothing: the word `undefined` was set under each of those notes.
   */
  private _allLyrics?: Lyric[];
  private _durationValue?: number;

  get allLyrics(): Lyric[] {
    if (this._allLyrics !== undefined) return this._allLyrics;

    const hasLyrics = this.lyrics && this.lyrics.length > 0;

    if (!hasLyrics && !this.lyric) {
      this._allLyrics = EMPTY_LYRICS;
      return EMPTY_LYRICS;
    }

    const stored = hasLyrics ? this.lyrics! : [this.lyric!];
    const normalized = stored.map((entry) => {
      const value: Lyric | string = entry;

      return typeof value === 'string' ? { text: value } : value;
    });
    this._allLyrics = normalized;
    return normalized;
  }

  /**
   * Backward compatibility getter for single articulation
   */
  get articulation(): Articulation | undefined {
    return this.articulations[0];
  }

  /**
   * Get the duration value (quarter note = 1)
   */
  getDurationValue(): number {
    if (this._durationValue !== undefined) return this._durationValue;
    if (this.isGrace) {
      this._durationValue = 0;
      return 0;
    }

    let val = calculateDurationValue(this.duration, this.dotCount);

    if (this.tuplet) {
      val = val * (this.tuplet.normal / this.tuplet.actual);
    }

    if (this.nestedTuplets && this.nestedTuplets.length > 0) {
      for (let i = 0; i < this.nestedTuplets.length; i++) {
        const nt = this.nestedTuplets[i];
        val = val * (nt.normal / nt.actual);
      }
    }

    this._durationValue = val;
    return val;
  }

  /**
   * Check if this note should be beamed (eighth or shorter)
   */
  isBeamable(): boolean {
    return (
      !this.isRest &&
      (this.duration === Duration.Eighth ||
        this.duration === Duration.Sixteenth ||
        this.duration === Duration.ThirtySecond ||
        this.duration === Duration.SixtyFourth ||
        this.duration === Duration.OneHundredTwentyEighth ||
        this.duration === Duration.TwoHundredFiftySixth)
    );
  }

  withGrace(isGrace: boolean): Note {
    return this.setFields({ isGrace: isGrace });
  }

  withGraceDetails(grace?: GraceNote): Note {
    return this.setFields({ grace });
  }

  withCue(isCue: boolean): Note {
    return this.setFields({ isCue: isCue });
  }

  withChord(chord?: string): Note {
    return this.setFields({ chord: chord });
  }

  transpose(semitones: number, diatonicSteps?: number): Note {
    if (this.isRest || !this.pitch) {
      return this;
    }

    const newPitch = this.pitch.transpose(semitones, diatonicSteps);
    const newAccidental = newPitch.alter === 0 ? undefined : accidentalForAlter(newPitch.alter);

    return this.setFields({ pitch: newPitch, accidental: newAccidental });
  }

  transposeOctave(octaves: number): Note {
    if (!this.pitch || this.isRest) return this;
    const newPitch = new Pitch(
      this.pitch.midiNumber + octaves * 12,
      this.pitch.step,
      this.pitch.alter,
      this.pitch.octave + octaves,
    );
    return this.withPitch(newPitch);
  }

  transposeDiatonic(steps: number): Note {
    if (this.isRest || !this.pitch) {
      return this;
    }

    const newPitch = this.pitch.transposeDiatonic(steps);
    return this.withPitch(newPitch).withAccidental(undefined);
  }

  toggleEnharmonic(): Note {
    if (!this.pitch || this.isRest) return this;

    const newPitch = this.pitch.withEnharmonicNext();
    const newAccidental = newPitch.alter === 0 ? undefined : accidentalForAlter(newPitch.alter);

    return this.withPitch(newPitch).withAccidental(newAccidental);
  }

  withPitch(pitch: Pitch): Note {
    return this.setFields({ pitch: pitch, isRest: false });
  }

  withArticulation(articulation?: Articulation): Note {
    return this.setFields({ articulations: articulation ? [articulation] : [] });
  }

  withArticulations(articulations: Articulation[]): Note {
    return this.setFields({ articulations: articulations });
  }

  withDynamic(dynamic?: Dynamic): Note {
    // A side chosen for a mark that is gone would come back with the next one written here.
    return dynamic
      ? this.setFields({ dynamic })
      : this.setFields({ dynamic: undefined, dynamicPlacement: undefined });
  }

  /** Writes this note's dynamic on the given side of its staff, or back where the staff puts it. */
  withDynamicPlacement(placement?: 'above' | 'below'): Note {
    return this.setFields({ dynamicPlacement: placement });
  }

  withTie(tie?: boolean): Note {
    const tieSpans = tie ? [{ placement: 'start' as const, number: 1 }] : [];
    return this.setFields({ tie: tie, tieSpans: tieSpans });
  }

  withSlur(slur?: Slur): Note {
    const slurs = slur ? [slur] : [];
    return this.setFields({ slur: slur, slurs: slurs });
  }

  withSlurs(slurs: Slur[]): Note {
    const slur = slurs[0];
    return this.setFields({ slur: slur, slurs: slurs });
  }

  withTuplet(tuplet?: Tuplet): Note {
    return this.setFields({ tuplet: tuplet });
  }

  withLyric(lyric?: Lyric): Note {
    return this.setFields({ lyric: lyric });
  }

  withLyrics(lyrics: Lyric[]): Note {
    return this.setFields({ lyrics: lyrics });
  }

  withHairpin(hairpin?: Hairpin): Note {
    return this.setFields({ hairpin: hairpin });
  }

  withAccidental(accidental?: Accidental): Note {
    return this.setFields({ accidental: accidental });
  }

  /**
   * Apply the accidental a user picked, respelling the pitch to match.
   *
   * `withAccidental` only labels the note. What actually prints is decided from `pitch.alter`
   * by `resolveMeasureAccidentals`, and playback and export read the pitch too — so setting
   * the field alone leaves a sharp that neither shows nor sounds.
   *
   * The alteration is absolute rather than relative, as accidental buttons are everywhere
   * else: sharp on a D♭ gives D♯, and clearing it gives D.
   */
  applyAccidental(accidental?: Accidental): Note {
    if (this.isRest || !this.pitch) return this;

    const newPitch = this.pitch.withAlter(alterForAccidental(accidental));
    return this.setFields({ pitch: newPitch, accidental: accidental });
  }

  withAccidentalDisplay(accidentalDisplay?: AccidentalDisplay): Note {
    return this.setFields({ accidentalDisplay: accidentalDisplay });
  }

  withDuration(duration: Duration, dotCount: number = 0): Note {
    return this.setFields({ duration: duration, dotCount: dotCount });
  }

  withRest(isRest: boolean): Note {
    return this.setFields({ pitch: isRest ? undefined : this.pitch, isRest: isRest });
  }

  withFretboardDiagram(diagram?: FretboardDiagram): Note {
    return this.setFields({ fretboardDiagram: diagram });
  }

  withBeamFan(beamFan?: BeamFan): Note {
    return this.setFields({ beamFan });
  }

  withBeamGroup(beamGroup?: number): Note {
    const preservedBeamLevels = beamGroup === this.beamGroup ? this.beamLevels : undefined;

    return this.setFields({ beamGroup: beamGroup, beamLevels: preservedBeamLevels });
  }

  withGlissando(glissando?: Glissando): Note {
    return this.setFields({ glissando: glissando });
  }

  withArpeggio(arpeggio?: Arpeggio): Note {
    return this.setFields({ arpeggio: arpeggio });
  }

  withBracketLine(bracketLine?: BracketLine): Note {
    return this.setFields({ bracketLine });
  }

  withOttava(ottava?: Ottava): Note {
    return this.setFields({ ottava: ottava });
  }

  withPedal(pedal?: Pedal): Note {
    return this.setFields({ pedal: pedal });
  }

  withOrnament(ornament?: Ornament): Note {
    return this.setFields({
      ornament: ornament,
      ornamentDetails: ornament ? this.ornamentDetails : undefined,
    });
  }

  withOrnamentDetails(ornamentDetails?: OrnamentDetails): Note {
    return this.setFields({ ornamentDetails: ornamentDetails });
  }

  withFermataShape(fermataShape?: FermataShape): Note {
    return this.setFields({ fermataShape });
  }

  /**
   * Place this note at a fret on a string.
   *
   * When a `tuning` is supplied the sounding pitch is recomputed from the position, which
   * is what keeps tab edits and playback in agreement. Without one the pitch is left alone
   * — callers that genuinely only want to relabel the position can omit it.
   */
  withTab(fret: number, string: number, tuning?: Tuning, capo: number = 0): Note {
    const overrides: NoteOverrides = { fret, string };

    if (tuning) {
      const pitch = fretToPitch(tuning, string, fret, capo);
      if (pitch) overrides.pitch = pitch;
    }

    return this.copyWith(overrides);
  }

  /**
   * Re-derive the tab position from the note's pitch. Used after a transposition or a
   * pitch edit so the fret follows the sound. A pitch that falls outside the instrument's
   * range loses its position rather than showing a nonsense fret.
   */
  withTabFromPitch(tuning: Tuning, capo: number = 0, options: FretOptions = {}): Note {
    if (this.isRest || !this.pitch) return this;
    const position = midiToFret(tuning, this.pitch.midiNumber, { ...options, capo });

    return position
      ? this.copyWith({ string: position.string, fret: position.fret })
      : this.copyWith({}, ['string', 'fret']);
  }

  /** Drop any tab position, leaving the pitch untouched. */
  withoutTab(): Note {
    return this.copyWith({}, ['string', 'fret', 'isStringCircled']);
  }

  withSlide(slide?: Slide): Note {
    return slide ? this.copyWith({ slide }) : this.copyWith({}, ['slide']);
  }

  withLetRing(letRing?: 'start' | 'stop' | 'single'): Note {
    return letRing ? this.copyWith({ letRing }) : this.copyWith({}, ['letRing']);
  }

  withTapping(tapping?: boolean): Note {
    return tapping ? this.copyWith({ tapping: true }) : this.copyWith({}, ['tapping']);
  }

  /**
   * Mark this as a dead (muted) note. Tab draws it as an X and playback damps it, so the
   * notehead follows automatically unless the caller has already chosen a shape.
   */
  withDeadNote(deadNote?: boolean): Note {
    return deadNote
      ? this.copyWith({ deadNote: true, notehead: NoteheadShape.Cross })
      : this.copyWith({ notehead: NoteheadShape.Normal }, ['deadNote']);
  }

  withTremoloPicking(slashes?: number): Note {
    return slashes
      ? this.copyWith({ tremoloPicking: Math.min(3, Math.max(1, Math.round(slashes))) })
      : this.copyWith({}, ['tremoloPicking']);
  }

  withRake(rake?: boolean): Note {
    return rake ? this.copyWith({ rake: true }) : this.copyWith({}, ['rake']);
  }

  withWhammyBar(whammyBar?: WhammyBarType): Note {
    return whammyBar ? this.copyWith({ whammyBar }) : this.copyWith({}, ['whammyBar']);
  }

  /** Names which drum this note is, independently of where it is drawn. */
  withUnpitched(unpitched?: number): Note {
    return unpitched === undefined
      ? this.copyWith({}, ['unpitched'])
      : this.copyWith({ unpitched });
  }

  withStaffText(text?: string): Note {
    return this.setFields({ staffText: text });
  }

  withColor(color?: string): Note {
    return this.setFields({ color: color });
  }

  withNoteheadDisplay(noteheadDisplay?: NoteheadDisplay): Note {
    return this.setFields({ noteheadDisplay });
  }

  withFiguredBass(figuredBass?: string[]): Note {
    return this.setFields({ figuredBass: figuredBass?.length ? figuredBass : undefined });
  }

  withTremoloSpan(tremoloSpan?: TremoloSpan): Note {
    return this.setFields({ tremoloSpan });
  }

  withLaissezVibrer(laissezVibrer?: boolean): Note {
    return this.setFields({ laissezVibrer: laissezVibrer || undefined });
  }

  withRomanNumeral(romanNumeral?: string): Note {
    return this.setFields({ romanNumeral: romanNumeral || undefined });
  }

  withSticking(sticking?: 'L' | 'R'): Note {
    return this.setFields({ sticking });
  }

  withNotehead(notehead?: NoteheadShape): Note {
    return this.setFields({ notehead: notehead });
  }

  withBowing(bowing?: Bowing): Note {
    return this.setFields({ bowing: bowing });
  }

  withFingering(fingering?: number): Note {
    return this.setFields({ fingering: fingering });
  }

  withStemDirection(stemDirection?: StemDirection): Note {
    return this.setFields({ stemDirection: stemDirection });
  }

  withStringCircled(isStringCircled?: boolean): Note {
    return this.setFields({ isStringCircled: isStringCircled });
  }

  withPalmMute(palmMute?: 'start' | 'stop' | 'single'): Note {
    return this.setFields({ palmMute: palmMute });
  }

  withHammerOn(hammerOn?: 'start' | 'stop'): Note {
    return this.setFields({ hammerOn: hammerOn });
  }

  withPullOff(pullOff?: 'start' | 'stop'): Note {
    return this.setFields({ pullOff: pullOff });
  }

  withHarmonic(harmonic?: Harmonic): Note {
    return this.setFields({ harmonic: harmonic });
  }

  withBend(bend?: Bend): Note {
    return this.setFields({ bend: bend });
  }

  withVibrato(vibrato?: 'start' | 'stop' | 'single'): Note {
    return this.setFields({ vibrato: vibrato });
  }

  withHomeStaffIndex(homeStaffIndex?: number): Note {
    return this.setFields({ homeStaffIndex });
  }

  withCrossStaff(crossStaff?: 'up' | 'down'): Note {
    return this.setFields({ crossStaff });
  }

  withSecondaryBeamBreak(secondaryBeamBreak?: boolean): Note {
    return this.setFields({ secondaryBeamBreak });
  }

  toJSON(): NoteJSON {
    return {
      duration: this.duration,
      pitch: this.isRest
        ? undefined
        : this.pitch
          ? {
              midiNumber: this.pitch.midiNumber,
              step: this.pitch.step,
              alter: this.pitch.alter,
              octave: this.pitch.octave,
            }
          : undefined,
      isRest: this.isRest || undefined,
      isDotted: this.isDotted || undefined,
      dotCount: this.dotCount || undefined,
      accidental: this.accidental,
      beamGroup: this.beamGroup,
      beamLevels: this.beamLevels,
      articulations: this.articulations.length > 0 ? this.articulations : undefined,
      dynamic: this.dynamic,
      tie: this.tie,
      slur: this.slur,
      tieSpans: this.tieSpans.length > 0 ? this.tieSpans : undefined,
      slurs: this.slurs.length > 0 ? this.slurs : undefined,
      tuplet: this.tuplet,
      hairpin: this.hairpin,
      isGrace: this.isGrace || undefined,
      isCue: this.isCue || undefined,
      lyric: this.lyric,
      chord: this.chord,
      glissando: this.glissando,
      arpeggio: this.arpeggio,
      ottava: this.ottava,
      pedal: this.pedal,
      ornament: this.ornament,
      fret: this.fret,
      string: this.string,
      fretboardDiagram: this.fretboardDiagram,
      lyrics: this.lyrics,
      staffText: this.staffText,
      color: this.color,
      notehead: this.notehead,
      bowing: this.bowing,
      fingering: this.fingering,
      stemDirection: this.stemDirection,
      isStringCircled: this.isStringCircled,
      palmMute: this.palmMute,
      hammerOn: this.hammerOn,
      pullOff: this.pullOff,
      grace: this.grace,
      accidentalDisplay: this.accidentalDisplay,
      restDisplay: this.restDisplay,
      ornamentDetails: this.ornamentDetails,
      fermataShape: this.fermataShape,
      harmonic: this.harmonic,
      bend: this.bend,
      vibrato: this.vibrato,
      placement: this.placement,
      slide: this.slide,
      letRing: this.letRing,
      tapping: this.tapping,
      deadNote: this.deadNote,
      tremoloPicking: this.tremoloPicking,
      rake: this.rake,
      unpitched: this.unpitched,
      noteheadDisplay: this.noteheadDisplay,
      figuredBass: this.figuredBass,
      tremoloSpan: this.tremoloSpan,
      laissezVibrer: this.laissezVibrer,
      romanNumeral: this.romanNumeral,
      sticking: this.sticking,
      staffTextPlacement: this.staffTextPlacement,
      homeStaffIndex: this.homeStaffIndex,
      crossStaff: this.crossStaff,
      secondaryBeamBreak: this.secondaryBeamBreak,
      clefBefore: this.clefBefore,
      fingeringPlacement: this.fingeringPlacement,
      dynamicPlacement: this.dynamicPlacement,
      whammyBar: this.whammyBar,
      beamOverride: this.beamOverride,
      stemLengthDelta: this.stemLengthDelta,
      markingOffsets:
        this.markingOffsets && Object.keys(this.markingOffsets).length > 0
          ? this.markingOffsets
          : undefined,
      // Both were read back by `fromJSON` and never written, so a saved score lost its
      // feathered beams and its bracket lines on the way to disk.
      beamFan: this.beamFan,
      bracketLine: this.bracketLine,
      stemlet: this.stemlet || undefined,
      frenchBeam: this.frenchBeam || undefined,
      nestedTuplets:
        this.nestedTuplets && this.nestedTuplets.length > 0 ? this.nestedTuplets : undefined,
      crossBarlineBeam: this.crossBarlineBeam || undefined,
      // Legacy field (optional)
      articulation: this.articulations.length > 0 ? this.articulations[0] : undefined,
    };
  }

  withStemlet(stemlet?: boolean): Note {
    return this.setFields({ stemlet: stemlet || undefined });
  }

  withFrenchBeam(frenchBeam?: boolean): Note {
    return this.setFields({ frenchBeam: frenchBeam || undefined });
  }

  withNestedTuplets(nestedTuplets?: Tuplet[]): Note {
    return this.setFields({
      nestedTuplets: nestedTuplets && nestedTuplets.length > 0 ? nestedTuplets : undefined,
    });
  }

  withCrossBarlineBeam(crossBarlineBeam?: 'start' | 'stop' | boolean): Note {
    return this.setFields({ crossBarlineBeam: crossBarlineBeam || undefined });
  }

  withBeamOverride(beamOverride?: BeamOverride): Note {
    return this.setFields({ beamOverride });
  }

  withStemLengthDelta(stemLengthDelta?: number): Note {
    return this.setFields({
      stemLengthDelta:
        stemLengthDelta !== undefined && Math.abs(stemLengthDelta) > 1e-4
          ? stemLengthDelta
          : undefined,
    });
  }

  withMarkingOffset(key: string, offset?: { dx: number; dy: number }): Note {
    const next: Record<string, { dx: number; dy: number }> = { ...(this.markingOffsets ?? {}) };

    if (!offset || (Math.abs(offset.dx) < 1e-4 && Math.abs(offset.dy) < 1e-4)) {
      delete next[key];
    } else {
      next[key] = { dx: Math.round(offset.dx * 100) / 100, dy: Math.round(offset.dy * 100) / 100 };
    }
    return this.setFields({
      markingOffsets: Object.keys(next).length > 0 ? next : undefined,
    });
  }

  withSlurBezierOffsets(slurNumber: number = 1, bezierOffsets?: SlurControlOffsets): Note {
    const hasValues =
      bezierOffsets &&
      Object.values(bezierOffsets).some((v) => typeof v === 'number' && Math.abs(v) > 1e-4);
    const cleanOffsets = hasValues ? bezierOffsets : undefined;
    const nextSlurs = this.slurs.map((s) =>
      (s.number ?? 1) === slurNumber ? { ...s, bezierOffsets: cleanOffsets } : s,
    );
    const nextSingle =
      this.slur && (this.slur.number ?? 1) === slurNumber
        ? { ...this.slur, bezierOffsets: cleanOffsets }
        : this.slur;
    return this.setFields({ slurs: nextSlurs, slur: nextSingle });
  }

  withTieBezierOffsets(tieNumber: number = 1, bezierOffsets?: SlurControlOffsets): Note {
    const hasValues =
      bezierOffsets &&
      Object.values(bezierOffsets).some((v) => typeof v === 'number' && Math.abs(v) > 1e-4);
    const cleanOffsets = hasValues ? bezierOffsets : undefined;
    const baseSpans =
      this.tieSpans.length > 0
        ? this.tieSpans
        : this.tie
          ? [{ placement: 'start' as const, number: 1 }]
          : [];
    const nextSpans = baseSpans.map((t) =>
      (t.number ?? 1) === tieNumber ? { ...t, bezierOffsets: cleanOffsets } : t,
    );
    return this.setFields({ tieSpans: nextSpans });
  }

  withTieDirection(direction?: 'up' | 'down', tieNumber: number = 1): Note {
    const baseSpans =
      this.tieSpans.length > 0
        ? this.tieSpans
        : this.tie
          ? [{ placement: 'start' as const, number: 1 }]
          : [];
    const nextSpans = baseSpans.map((t) =>
      (t.number ?? 1) === tieNumber && t.placement === 'start' ? { ...t, direction } : t,
    );
    return this.setFields({ tieSpans: nextSpans });
  }

  resetEngraveOverrides(): Note {
    const cleanSlurs = this.slurs.map(({ bezierOffsets: _b, ...rest }) => rest);
    const cleanSlur = this.slur ? (({ bezierOffsets: _b, ...rest }) => rest)(this.slur) : undefined;
    const cleanTies = this.tieSpans.map(({ bezierOffsets: _b, ...rest }) => rest);
    return this.copyWith(
      {
        slurs: cleanSlurs,
        slur: cleanSlur,
        tieSpans: cleanTies,
      },
      ['beamOverride', 'stemLengthDelta', 'markingOffsets'],
    );
  }

  static fromJSON(data: NoteJSON): Note {
    const pitch = data.pitch
      ? new Pitch(data.pitch.midiNumber, data.pitch.step, data.pitch.alter, data.pitch.octave)
      : undefined;

    // Handle migration from single articulation to array
    let articulations: Articulation[] = [];

    if (data.articulations && Array.isArray(data.articulations)) {
      articulations = data.articulations as Articulation[];
    } else if (data.articulation) {
      articulations = [data.articulation as Articulation];
    }

    const note = new Note(
      data.duration as Duration,
      pitch,
      data.isRest ?? false,
      data.dotCount !== undefined ? data.dotCount : data.isDotted ? 1 : 0,
      data.accidental as Accidental | undefined,
      data.beamGroup,
      articulations,
      data.dynamic as Dynamic | undefined,
      data.tie,
      data.slur,
      data.tuplet,
      data.hairpin,
      data.isGrace ?? false,
      data.isCue ?? false,
      data.lyric,
      data.chord,
      data.glissando,
      data.arpeggio,
      data.ottava,
      data.bracketLine,
      data.pedal,
      data.ornament as Ornament | undefined,
      data.fret,
      data.string,
      data.fretboardDiagram,
      data.lyrics,
      data.staffText,
      data.color,
      data.notehead as NoteheadShape | undefined,
      data.bowing as Bowing | undefined,
      data.fingering,
      data.stemDirection as StemDirection | undefined,
      data.isStringCircled,
      data.palmMute,
      data.hammerOn,
      data.pullOff,
      data.tieSpans || [],
      data.slurs && data.slurs.length > 0 ? data.slurs : data.slur ? [data.slur] : [],
      data.beamLevels,
      data.beamFan,
      data.grace,
      data.accidentalDisplay,
      data.restDisplay,
      data.ornamentDetails,
      data.fermataShape,
      data.harmonic,
      data.bend,
      data.vibrato as 'start' | 'stop' | 'single' | undefined,
      data.placement,
      data.slide,
      data.letRing,
      data.tapping,
      data.deadNote,
      data.tremoloPicking,
      data.rake,
      data.unpitched,
      data.noteheadDisplay,
      data.figuredBass,
      data.tremoloSpan,
      data.laissezVibrer,
      data.romanNumeral,
      data.sticking,
      data.staffTextPlacement,
      data.homeStaffIndex,
      data.crossStaff,
      data.secondaryBeamBreak,
      data.clefBefore as Clef | undefined,
      data.fingeringPlacement,
      data.dynamicPlacement,
      data.whammyBar,
      data.beamOverride,
      data.stemLengthDelta,
      data.markingOffsets,
      data.stemlet,
      data.frenchBeam,
      data.nestedTuplets,
      data.crossBarlineBeam,
    );
    return note;
  }
}

export interface NoteJSON {
  duration: string;
  pitch?: { midiNumber: number; step: number; alter: number; octave: number };
  isRest?: boolean;
  isDotted?: boolean;
  dotCount?: number;
  accidental?: string;
  beamGroup?: number;
  articulations?: Articulation[];
  articulation?: string;
  dynamic?: string;
  tie?: boolean;
  slur?: Slur;
  slurs?: Slur[];
  tuplet?: Tuplet;
  hairpin?: Hairpin;
  isGrace?: boolean;
  isCue?: boolean;
  lyric?: Lyric;
  lyrics?: Lyric[];
  chord?: string;
  glissando?: Glissando;
  arpeggio?: Arpeggio;
  ottava?: Ottava;
  bracketLine?: BracketLine;
  pedal?: Pedal;
  ornament?: string;
  fret?: number;
  string?: number;
  fretboardDiagram?: FretboardDiagram;
  staffText?: string;
  color?: string;
  notehead?: string;
  bowing?: string;
  fingering?: number;
  stemDirection?: string;
  isStringCircled?: boolean;
  palmMute?: 'start' | 'stop' | 'single';
  hammerOn?: 'start' | 'stop';
  pullOff?: 'start' | 'stop';
  tieSpans?: TieSpan[];
  beamLevels?: BeamLevels;
  beamFan?: BeamFan;
  grace?: GraceNote;
  accidentalDisplay?: AccidentalDisplay;
  restDisplay?: RestDisplay;
  ornamentDetails?: OrnamentDetails;
  fermataShape?: FermataShape;
  harmonic?: Harmonic;
  bend?: Bend;
  vibrato?: string;
  placement?: Placement;
  slide?: Slide;
  letRing?: 'start' | 'stop' | 'single';
  tapping?: boolean;
  deadNote?: boolean;
  tremoloPicking?: number;
  rake?: boolean;
  unpitched?: number;
  noteheadDisplay?: NoteheadDisplay;
  figuredBass?: string[];
  tremoloSpan?: TremoloSpan;
  laissezVibrer?: boolean;
  romanNumeral?: string;
  sticking?: 'L' | 'R';
  staffTextPlacement?: 'above' | 'below';
  homeStaffIndex?: number;
  crossStaff?: 'up' | 'down';
  secondaryBeamBreak?: boolean;
  clefBefore?: string;
  fingeringPlacement?: 'above' | 'below';
  dynamicPlacement?: 'above' | 'below';
  whammyBar?: WhammyBarType;
  beamOverride?: BeamOverride;
  stemLengthDelta?: number;
  markingOffsets?: Record<string, { dx: number; dy: number }>;
  stemlet?: boolean;
  frenchBeam?: boolean;
  nestedTuplets?: Tuplet[];
  crossBarlineBeam?: 'start' | 'stop' | boolean;
}

/** Field-by-field overrides accepted by {@link Note.copyWith}. */
export interface NoteOverrides {
  duration?: Duration;
  pitch?: Pitch;
  isRest?: boolean;
  dotCount?: number;
  accidental?: Accidental;
  beamGroup?: number;
  articulations?: Articulation[];
  dynamic?: Dynamic;
  tie?: boolean;
  slur?: Slur;
  tuplet?: Tuplet;
  hairpin?: Hairpin;
  isGrace?: boolean;
  isCue?: boolean;
  lyric?: Lyric;
  chord?: string;
  glissando?: Glissando;
  arpeggio?: Arpeggio;
  ottava?: Ottava;
  bracketLine?: BracketLine;
  pedal?: Pedal;
  ornament?: Ornament;
  fret?: number;
  string?: number;
  fretboardDiagram?: FretboardDiagram;
  lyrics?: Lyric[];
  staffText?: string;
  color?: string;
  notehead?: NoteheadShape;
  bowing?: Bowing;
  fingering?: number;
  stemDirection?: StemDirection;
  isStringCircled?: boolean;
  palmMute?: 'start' | 'stop' | 'single';
  hammerOn?: 'start' | 'stop';
  pullOff?: 'start' | 'stop';
  tieSpans?: TieSpan[];
  slurs?: Slur[];
  beamLevels?: BeamLevels;
  beamFan?: BeamFan;
  grace?: GraceNote;
  accidentalDisplay?: AccidentalDisplay;
  restDisplay?: RestDisplay;
  ornamentDetails?: OrnamentDetails;
  fermataShape?: FermataShape;
  harmonic?: Harmonic;
  bend?: Bend;
  vibrato?: 'start' | 'stop' | 'single';
  placement?: Placement;
  slide?: Slide;
  letRing?: 'start' | 'stop' | 'single';
  tapping?: boolean;
  deadNote?: boolean;
  tremoloPicking?: number;
  rake?: boolean;
  unpitched?: number;
  noteheadDisplay?: NoteheadDisplay;
  figuredBass?: string[];
  tremoloSpan?: TremoloSpan;
  laissezVibrer?: boolean;
  romanNumeral?: string;
  sticking?: 'L' | 'R';
  staffTextPlacement?: 'above' | 'below';
  homeStaffIndex?: number;
  crossStaff?: 'up' | 'down';
  secondaryBeamBreak?: boolean;
  clefBefore?: Clef;
  fingeringPlacement?: 'above' | 'below';
  dynamicPlacement?: 'above' | 'below';
  whammyBar?: WhammyBarType;
  beamOverride?: BeamOverride;
  stemLengthDelta?: number;
  markingOffsets?: Record<string, { dx: number; dy: number }>;
  stemlet?: boolean;
  frenchBeam?: boolean;
  nestedTuplets?: Tuplet[];
  crossBarlineBeam?: 'start' | 'stop' | boolean;
}
