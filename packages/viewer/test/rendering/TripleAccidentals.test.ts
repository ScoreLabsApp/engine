import { describe, expect, it, vi } from 'vitest';

import { packAccidentalColumns } from '../../layouts/NoteLayout';
import {
  Accidental,
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '../../models/types';
import { accidentalGlyph, accidentalInkSpaces } from '../../rendering/glyphs/AccidentalGlyphs';
import { SMUFL } from '../../rendering/glyphs/smufl';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Triple sharp and triple flat', () => {
  it('resolves correct SMuFL glyphs for triple sharp and triple flat', () => {
    expect(accidentalGlyph(Accidental.TripleSharp)).toBe(SMUFL.accidentalTripleSharp);
    expect(accidentalGlyph(Accidental.TripleFlat)).toBe(SMUFL.accidentalTripleFlat);
    expect(SMUFL.accidentalTripleSharp).toBe('\uE265');
    expect(SMUFL.accidentalTripleFlat).toBe('\uE266');
  });

  it('measures vertical ink spaces appropriate for triple sharp and flat', () => {
    // Triple flat should have flat bounds (tall above, short below)
    const flatInk = accidentalInkSpaces(Accidental.TripleFlat);
    expect(flatInk.top).toBeCloseTo(-1.9);
    expect(flatInk.bottom).toBeCloseTo(0.5);

    // Triple sharp should straddle the notehead
    const sharpInk = accidentalInkSpaces(Accidental.TripleSharp);
    expect(sharpInk.top).toBeCloseTo(-1.5);
    expect(sharpInk.bottom).toBeCloseTo(1.5);
  });

  it('exports triple-sharp and triple-flat to MusicXML properly', () => {
    const note1 = new Note(
      Duration.Quarter,
      new Pitch(63, 1, 3, 4), // D###
      false,
      0,
      Accidental.TripleSharp,
    );
    const note2 = new Note(
      Duration.Quarter,
      new Pitch(68, 5, -3, 4), // Abb
      false,
      0,
      Accidental.TripleFlat,
    );

    const measure = new Measure([[new NoteSet([note1]), new NoteSet([note2])]]);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Test', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    const xml = MusicXMLExporter.export(score);

    expect(xml).toContain('<accidental>triple-sharp</accidental>');
    expect(xml).toContain('<accidental>triple-flat</accidental>');
    expect(xml).toContain('<alter>3</alter>');
    expect(xml).toContain('<alter>-3</alter>');
  });

  it('allocates sufficient horizontal space for triple accidentals in layout', () => {
    const item = (midi: number, staffPosition: number, sign: Accidental) => ({
      staffPosition,
      note: new Note(Duration.Quarter, new Pitch(midi)),
      resolvedAccidental: sign,
    });

    const tripleFlat = item(68, 5, Accidental.TripleFlat);
    const { totalSpaces: flatSpaces } = packAccidentalColumns([tripleFlat]);
    expect(flatSpaces).toBeGreaterThanOrEqual(1.9);

    const tripleSharp = item(63, 1, Accidental.TripleSharp);
    const { totalSpaces: sharpSpaces } = packAccidentalColumns([tripleSharp]);
    expect(sharpSpaces).toBeGreaterThanOrEqual(1.5);
  });

  it('is gated by advancedPalette in the palette toolbar', () => {
    const t = viewerTranslations.en as unknown as Record<string, string>;
    const basicItems = resolveSubmenuItems(['triplesharp', 'tripleflat'], {} as never, {
      advancedPalette: false,
      t,
    });
    expect(basicItems).toHaveLength(0);

    const advancedItems = resolveSubmenuItems(['triplesharp', 'tripleflat'], {} as never, {
      advancedPalette: true,
      t,
    });
    expect(advancedItems).toHaveLength(2);
    expect(advancedItems[0].id).toBe('triplesharp');
    expect(advancedItems[1].id).toBe('tripleflat');
  });

  it('triggers onAccidentalChange and reflects selected state in toolbar palette', () => {
    const onAccidentalChange = vi.fn();
    const t = viewerTranslations.en as unknown as Record<string, string>;

    const items = resolveSubmenuItems(
      ['triplesharp', 'tripleflat'],
      {
        selectedAccidental: Accidental.TripleSharp,
        onAccidentalChange,
      } as unknown as Parameters<typeof resolveSubmenuItems>[1],
      {
        advancedPalette: true,
        t,
      },
    );

    expect(items).toHaveLength(2);
    expect(items[0].id).toBe('triplesharp');
    expect(items[0].selected).toBe(true);
    expect(items[1].id).toBe('tripleflat');
    expect(items[1].selected).toBe(false);

    // Clicking triplesharp when already selected toggles it off
    items[0].action();
    expect(onAccidentalChange).toHaveBeenCalledWith(null);

    // Clicking tripleflat selects triple flat
    items[1].action();
    expect(onAccidentalChange).toHaveBeenCalledWith(Accidental.TripleFlat);
  });

  it('shifts sounding pitch by +/- 3 semitones when applied to a note', () => {
    // Middle C is MIDI 60 (alter: 0)
    const c4 = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4));

    const cTripleSharp = c4.applyAccidental(Accidental.TripleSharp);
    expect(cTripleSharp.accidental).toBe(Accidental.TripleSharp);
    expect(cTripleSharp.pitch?.alter).toBe(3);
    expect(cTripleSharp.pitch?.midiNumber).toBe(63);

    const cTripleFlat = c4.applyAccidental(Accidental.TripleFlat);
    expect(cTripleFlat.accidental).toBe(Accidental.TripleFlat);
    expect(cTripleFlat.pitch?.alter).toBe(-3);
    expect(cTripleFlat.pitch?.midiNumber).toBe(57);
  });
});
