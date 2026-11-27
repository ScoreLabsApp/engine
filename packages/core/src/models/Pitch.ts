import { Clef } from './types.js';

/**
 * Pitch representation using MIDI numbers and explicit spelling (step, alter, octave).
 */
export class Pitch {
  public readonly step: number; // 0=C, 1=D, 2=E, 3=F, 4=G, 5=A, 6=B
  public readonly alter: number; // -1=flat, 0=natural, 1=sharp, etc.
  public readonly octave: number;

  constructor(
    public readonly midiNumber: number,
    step?: number,
    alter?: number,
    octave?: number,
  ) {
    if (step !== undefined && alter !== undefined && octave !== undefined) {
      this.step = step;
      this.alter = alter;
      this.octave = octave;
    } else {
      // Default spelling based on MIDI number (favors sharps)
      this.octave = Math.floor(midiNumber / 12) - 1;
      const chromaticToDiatonic = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
      this.step = chromaticToDiatonic[midiNumber % 12];
      const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
      this.alter = (midiNumber % 12) - diatonicToChromatic[this.step];
    }
  }

  getNoteName(): string {
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    return noteNames[this.midiNumber % 12];
  }

  getOctave(): number {
    return this.octave;
  }

  getStaffPosition(clef: Clef): number {
    return Pitch.staffPositionOf(this.step, this.octave, clef);
  }

  /**
   * Where a letter in an octave sits on the staff, in diatonic steps from the middle line.
   *
   * The same answer as `getStaffPosition`, for the things that have a letter and an octave but
   * no note — a key signature's accidentals, most of all, which are placed by letter and never
   * sound.
   */
  static staffPositionOf(step: number, octave: number, clef: Clef): number {
    const middleLineAbsStep: Record<Clef, number> = {
      [Clef.Treble]: 4 * 7 + 6, // B4
      [Clef.Treble8vaBassa]: 3 * 7 + 6, // B3
      [Clef.Treble8vaAlta]: 5 * 7 + 6, // B5
      [Clef.Treble15maAlta]: 6 * 7 + 6, // B6
      [Clef.Bass]: 3 * 7 + 1, // D3
      [Clef.Bass8vaBassa]: 2 * 7 + 1, // D2
      [Clef.Bass8vaAlta]: 4 * 7 + 1, // D4
      [Clef.Bass15maBassa]: 1 * 7 + 1, // D1
      [Clef.Alto]: 4 * 7 + 0, // C4
      [Clef.Tenor]: 3 * 7 + 5, // A3
      [Clef.Soprano]: 4 * 7 + 4, // G4 (C4 on line 1)
      [Clef.MezzoSoprano]: 4 * 7 + 2, // E4 (C4 on line 2)
      [Clef.Baritone]: 3 * 7 + 3, // F3 (C4 on line 5)
      [Clef.FrenchViolin]: 5 * 7 + 1, // D5 (G4 on line 1)
      [Clef.Percussion]: 4 * 7 + 6, // B4
      [Clef.Tab]: 4 * 7 + 0, // C4
    };

    return octave * 7 + step - middleLineAbsStep[clef];
  }

  getAbsoluteDiatonicStep(): number {
    return this.octave * 7 + this.step;
  }

  getDiatonicStep(): number {
    return this.step;
  }

  transpose(semitones: number, diatonicSteps?: number): Pitch {
    if (semitones === 0 && (diatonicSteps === undefined || diatonicSteps === 0)) {
      return this;
    }

    const newMidi = this.midiNumber + semitones;

    // Common standard transposition intervals (used by transposing instruments)
    const commonDiatonic: Record<number, number> = {
      '-24': -14, // 2 octaves down
      '-21': -12, // Major 13th down (Baritone Sax)
      '-14': -8, // Major 9th down (Tenor Sax, Bass Clarinet)
      '-12': -7, // Octave down (Bass, Guitar, Contrabassoon)
      '-9': -5, // Major 6th down (Alto Sax)
      '-7': -4, // Perfect 5th down (French Horn, English Horn)
      '-5': -3, // Perfect 4th down
      '-2': -1, // Major 2nd down (B♭ Clarinet, Trumpet, Soprano Sax)
      '-1': -1, // Minor 2nd down
      0: 0,
      1: 1, // Minor 2nd up
      2: 1, // Major 2nd up (D Trumpet)
      3: 2, // Minor 3rd up (E♭ Clarinet)
      5: 3, // Perfect 4th up
      7: 4, // Perfect 5th up
      12: 7, // Octave up (Piccolo)
      24: 14, // 2 octaves up
    };

    const effectiveDiatonic =
      diatonicSteps !== undefined ? diatonicSteps : commonDiatonic[semitones];

    if (effectiveDiatonic !== undefined) {
      const totalSteps = this.octave * 7 + this.step + effectiveDiatonic;
      const newOctave = Math.floor(totalSteps / 7);
      const newStep = ((totalSteps % 7) + 7) % 7;
      const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
      const baseMidi = (newOctave + 1) * 12 + diatonicToChromatic[newStep];
      const newAlter = newMidi - baseMidi;
      return new Pitch(newMidi, newStep, newAlter, newOctave);
    }

    return new Pitch(newMidi);
  }

  transposeDiatonic(steps: number): Pitch {
    const totalSteps = this.octave * 7 + this.step + steps;
    const newOctave = Math.floor(totalSteps / 7);
    const newStep = ((totalSteps % 7) + 7) % 7;

    const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
    const newMidi = (newOctave + 1) * 12 + diatonicToChromatic[newStep];

    return new Pitch(newMidi, newStep, 0, newOctave);
  }

  /**
   * The same letter and octave, re-altered. The MIDI number follows the new alteration, so
   * the note sounds — and exports — as the accidental says.
   */
  withAlter(alter: number): Pitch {
    if (alter === this.alter) return this;

    const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
    const baseMidi = (this.octave + 1) * 12 + diatonicToChromatic[this.step];

    return new Pitch(baseMidi + alter, this.step, alter, this.octave);
  }

  withEnharmonicNext(): Pitch {
    const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
    const candidates: { step: number; alter: number; octave: number }[] = [];

    for (let o = this.octave - 1; o <= this.octave + 1; o++) {
      for (let s = 0; s < 7; s++) {
        const baseMidi = (o + 1) * 12 + diatonicToChromatic[s];
        const diff = this.midiNumber - baseMidi;

        if (Math.abs(diff) <= 2) {
          candidates.push({ step: s, alter: diff, octave: o });
        }
      }
    }

    candidates.sort((a, b) => a.octave * 7 + a.step - (b.octave * 7 + b.step));

    const currentIndex = candidates.findIndex(
      (c) => c.step === this.step && c.alter === this.alter && c.octave === this.octave,
    );

    const nextIndex = (currentIndex + 1) % candidates.length;
    const next = candidates[nextIndex];

    return new Pitch(this.midiNumber, next.step, next.alter, next.octave);
  }

  static fromNoteName(note: string, octave: number): Pitch {
    const baseSteps: Record<string, number> = {
      C: 0,
      D: 1,
      E: 2,
      F: 3,
      G: 4,
      A: 5,
      B: 6,
    };
    const stepLabel = note[0].toUpperCase();
    const step = baseSteps[stepLabel] ?? 0;
    let alter = 0;
    if (note.includes('#')) alter = note.split('#').length - 1;
    if (note.includes('b')) alter = -(note.split('b').length - 1);
    if (note.includes('x')) alter = (note.split('x').length - 1) * 2;

    const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
    const midiNumber = (octave + 1) * 12 + diatonicToChromatic[step] + alter;

    return new Pitch(midiNumber, step, alter, octave);
  }

  static fromStaffPosition(clef: Clef, staffPosition: number): Pitch {
    const middleLineAbsStep: Record<Clef, number> = {
      [Clef.Treble]: 4 * 7 + 6, // B4
      [Clef.Treble8vaBassa]: 3 * 7 + 6, // B3
      [Clef.Treble8vaAlta]: 5 * 7 + 6, // B5
      [Clef.Treble15maAlta]: 6 * 7 + 6, // B6
      [Clef.Bass]: 3 * 7 + 1, // D3
      [Clef.Bass8vaBassa]: 2 * 7 + 1, // D2
      [Clef.Bass8vaAlta]: 4 * 7 + 1, // D4
      [Clef.Bass15maBassa]: 1 * 7 + 1, // D1
      [Clef.Alto]: 4 * 7 + 0, // C4
      [Clef.Tenor]: 3 * 7 + 5, // A3
      [Clef.Soprano]: 4 * 7 + 4, // G4
      [Clef.MezzoSoprano]: 4 * 7 + 2, // E4
      [Clef.Baritone]: 3 * 7 + 3, // F3
      [Clef.FrenchViolin]: 5 * 7 + 1, // D5
      [Clef.Percussion]: 4 * 7 + 0,
      [Clef.Tab]: 4 * 7 + 0,
    };

    const targetAbsStep = middleLineAbsStep[clef] + staffPosition;
    const newOctave = Math.floor(targetAbsStep / 7);
    const newStep = ((targetAbsStep % 7) + 7) % 7;

    const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
    const newMidi = (newOctave + 1) * 12 + diatonicToChromatic[newStep];

    return new Pitch(newMidi, newStep, 0, newOctave);
  }
}
