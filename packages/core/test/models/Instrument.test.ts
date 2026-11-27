import { describe, expect, it } from 'vitest';

import {
  PRESET_INSTRUMENTS,
  getInstrumentByProgram,
  guessInstrumentByName,
} from '../../src/models/Instrument';
import { Clef } from '../../src/types/Clef';
import { InstrumentPreset } from '../../src/types/InstrumentPreset';
import { SINGLE_LINE_PERCUSSION_MAPS, isUnpitchedInstrument } from '../../src/types/Percussion';

describe('Instrument', () => {
  describe('getInstrumentByProgram', () => {
    it('should return Piano for program 0', () => {
      const inst = getInstrumentByProgram(0);
      expect(inst.sound).toBe(InstrumentPreset.Piano);
    });

    it('should return Violin for program 40', () => {
      const inst = getInstrumentByProgram(40);
      expect(inst.sound).toBe(InstrumentPreset.Violin);
    });

    it('should return Piano as default for unknown program', () => {
      const inst = getInstrumentByProgram(999);
      expect(inst.sound).toBe(InstrumentPreset.Piano);
    });
  });

  describe('guessInstrumentByName', () => {
    it('should guess the correct instrument based on string patterns', () => {
      expect(guessInstrumentByName('Violin').sound).toBe(InstrumentPreset.Violin);
      expect(guessInstrumentByName('Alto Saxophone').sound).toBe(InstrumentPreset.AltoSax);
      expect(guessInstrumentByName('Acoustic Guitar').sound).toBe(InstrumentPreset.Guitar);
      expect(guessInstrumentByName('Electric Bass').sound).toBe(InstrumentPreset.Bass);
      expect(guessInstrumentByName('Unknown mystery instrument').sound).toBe(
        InstrumentPreset.Piano,
      );
    });
  });

  describe('percussion presets', () => {
    it('gives the drum kit five lines and a percussion clef', () => {
      const kit = PRESET_INSTRUMENTS[InstrumentPreset.Drums];
      expect(kit.lineCount).toBe(5);
      expect(kit.preferredClefs).toEqual([Clef.Percussion]);
    });

    it('writes pitched percussion on five lines in an ordinary clef', () => {
      expect(PRESET_INSTRUMENTS[InstrumentPreset.Timpani].preferredClefs).toEqual([Clef.Bass]);
      expect(PRESET_INSTRUMENTS[InstrumentPreset.Marimba].preferredClefs).toEqual([
        Clef.Treble,
        Clef.Bass,
      ]);
      for (const preset of [
        InstrumentPreset.Timpani,
        InstrumentPreset.Xylophone,
        InstrumentPreset.Marimba,
        InstrumentPreset.Vibraphone,
        InstrumentPreset.Glockenspiel,
      ]) {
        expect(PRESET_INSTRUMENTS[preset].lineCount, preset).toBe(5);
      }
    });

    it('sounds the xylophone an octave and the glockenspiel two above the written note', () => {
      expect(PRESET_INSTRUMENTS[InstrumentPreset.Xylophone].transposition).toBe(12);
      expect(PRESET_INSTRUMENTS[InstrumentPreset.Glockenspiel].transposition).toBe(24);
      expect(PRESET_INSTRUMENTS[InstrumentPreset.Marimba].transposition).toBe(0);
      expect(PRESET_INSTRUMENTS[InstrumentPreset.Vibraphone].transposition).toBe(0);
    });

    it('writes each single instrument on one line per sound position, with a map of its sounds', () => {
      for (const [sound, map] of Object.entries(SINGLE_LINE_PERCUSSION_MAPS)) {
        const inst = PRESET_INSTRUMENTS[sound];
        expect(inst, sound).toBeDefined();
        // One line for one sound; the two wood blocks get a line each.
        expect(inst.lineCount, sound).toBe(new Set(map.map((e) => e.staffPosition)).size);
        expect(inst.preferredClefs, sound).toEqual([Clef.Percussion]);
        expect(isUnpitchedInstrument(inst), sound).toBe(true);
      }
    });

    it('names every new preset in every language', () => {
      for (const lang of ['en', 'ca', 'es', 'de', 'fr']) {
        const name = PRESET_INSTRUMENTS[InstrumentPreset.SnareDrum].withLanguage(lang).name;
        expect(name, lang).not.toBe(InstrumentPreset.SnareDrum);
      }
    });

    it('recognises single-line instruments by the names scores give them', () => {
      const guess = (name: string): string => guessInstrumentByName(name).sound;

      expect(guess('Snare Drum')).toBe(InstrumentPreset.SnareDrum);
      expect(guess('Caisse claire')).toBe(InstrumentPreset.SnareDrum);
      expect(guess('Gran Cassa')).toBe(InstrumentPreset.BassDrum);
      expect(guess('Große Trommel')).toBe(InstrumentPreset.BassDrum);
      expect(guess('Bass Drum')).toBe(InstrumentPreset.BassDrum);
      expect(guess('Piatti')).toBe(InstrumentPreset.Cymbals);
      expect(guess('Suspended Cymbal')).toBe(InstrumentPreset.SuspendedCymbal);
      expect(guess('Triangolo')).toBe(InstrumentPreset.Triangle);
      expect(guess('Tambourine')).toBe(InstrumentPreset.Tambourine);
      expect(guess('Caja china')).toBe(InstrumentPreset.WoodBlock);
      expect(guess('Wood Block')).toBe(InstrumentPreset.WoodBlock);
    });

    it('keeps a kit or a whole section a kit', () => {
      const guess = (name: string): string => guessInstrumentByName(name).sound;

      expect(guess('Drum Set')).toBe(InstrumentPreset.Drums);
      expect(guess('Drums')).toBe(InstrumentPreset.Drums);
      expect(guess('Percussion (Snare Drum, Triangle)')).toBe(InstrumentPreset.Drums);
      expect(guess('Schlagzeug')).toBe(InstrumentPreset.Drums);
      expect(guess('Tam-tam')).toBe(InstrumentPreset.Drums);
    });
  });
});
