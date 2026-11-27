export enum HarmonicType {
  Natural = 'natural',
  Artificial = 'artificial',
}

export interface Harmonic {
  type: HarmonicType;
  printObject?: boolean;
}

export interface Bend {
  alter: number; // semitones (e.g., 1 for half, 2 for full)
  release?: boolean;
  preBend?: boolean;
}

export type WhammyBarType = 'dive' | 'scoop' | 'dip';

export interface Technical {
  harmonic?: Harmonic;
  bend?: Bend;
  tap?: boolean;
  vibrato?: 'start' | 'stop' | boolean;
  handVibrato?: boolean;
  whammyBar?: WhammyBarType;
}
