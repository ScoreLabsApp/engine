import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration, StemDirection } from '../../models/types';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { measureIsCondensed, toggleMeasureCondensing } from '../../src/utils/scoreUtils';

describe('Orchestral Condensing / Part Reduction (COND-1, Behind Bars pp. 509–514)', () => {
  it('exposes condenseParts under measures and techA2, techPrimo, techSecondo under techniqueText in the Note Palette', () => {
    const hasCondenseInMeasures = paletteSubmenus.measures.some((s) =>
      s.items.includes('condenseParts'),
    );
    expect(hasCondenseInMeasures).toBe(true);

    const condenseBtn = paletteButtons.measures.find((b) => b.id === 'condenseParts');
    expect(condenseBtn?.actionKey).toBe('onCondenseToggle');
    expect(condenseBtn?.isToggle).toBe(true);
    expect(condenseBtn?.toggleKey).toBe('isCondensed');

    const techSubmenu = paletteSubmenus.text.find((s) => s.id === 'techniqueText');
    expect(techSubmenu?.items).toEqual(
      expect.arrayContaining(['techA2', 'techPrimo', 'techSecondo']),
    );

    const a2Btn = paletteButtons.text.find((b) => b.id === 'techA2');
    const primoBtn = paletteButtons.text.find((b) => b.id === 'techPrimo');
    const secondoBtn = paletteButtons.text.find((b) => b.id === 'techSecondo');
    expect(a2Btn?.actionValue).toBe('a 2');
    expect(primoBtn?.actionValue).toBe('I.');
    expect(secondoBtn?.actionValue).toBe('II.');
  });

  it('condenses unison passages as "a 2", solo passages as "I." / "II.", and independent lines as two-voice "I. / II." with opposite stems, and reverts when toggled off', () => {
    // Bar 0: Unison (both Flute 1 & Flute 2 play C5 whole note) -> "a 2"
    // Bar 1: Flute 1 solo (D5) while Flute 2 rests -> "I."
    // Bar 2: Flute 2 solo (E5) while Flute 1 rests -> "II."
    // Bar 3: Divergent lines (Flute 1 plays G5, Flute 2 plays E5) -> 2 voices ("I. / II.")
    const fl1Bars = [
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(72))])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(74))])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(79))])]]),
    ];
    const fl2Bars = [
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(72))])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(76))])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(76))])]]),
    ];

    let score = new Score(
      'Condensing Test',
      'Composer',
      { fifths: 0 },
      [
        new Part('Flute 1', [new Staff(Clef.Treble, fl1Bars)], 'Fl. 1'),
        new Part('Flute 2', [new Staff(Clef.Treble, fl2Bars)], 'Fl. 2'),
      ],
      120,
    );

    for (let mIdx = 0; mIdx < 4; mIdx++) {
      score = toggleMeasureCondensing(score, 0, 0, mIdx, true);
    }

    const condensedBars = score.parts[0].staves[0].measures;

    // Bar 0: "a 2" single voice
    expect(measureIsCondensed(condensedBars[0])).toBe(true);
    expect(condensedBars[0].staffText).toBe('a 2');
    expect(condensedBars[0].voices).toHaveLength(1);
    expect(condensedBars[0].voices[0][0].staffText).toBe('a 2');

    // Bar 1: "I." solo
    expect(condensedBars[1].staffText).toBe('I.');
    expect(condensedBars[1].voices).toHaveLength(1);
    expect(condensedBars[1].voices[0][0].notes[0].pitch?.midiNumber).toBe(74);

    // Bar 2: "II." solo copied into condensed staff
    expect(condensedBars[2].staffText).toBe('II.');
    expect(condensedBars[2].voices).toHaveLength(1);
    expect(condensedBars[2].voices[0][0].notes[0].pitch?.midiNumber).toBe(76);

    // Bar 3: "I. / II." two voices with opposite stem directions (Up for I., Down for II.)
    expect(condensedBars[3].staffText).toBe('I. / II.');
    expect(condensedBars[3].voices).toHaveLength(2);
    expect(condensedBars[3].voices[0][0].stemDirection).toBe(StemDirection.Up);
    expect(condensedBars[3].voices[1][0].stemDirection).toBe(StemDirection.Down);

    // Toggle off condensing on Bar 3 -> reverts to single voice and clears label
    score = toggleMeasureCondensing(score, 0, 0, 3, false);
    const revertedBar3 = score.parts[0].staves[0].measures[3];
    expect(measureIsCondensed(revertedBar3)).toBe(false);
    expect(revertedBar3.voices).toHaveLength(1);
    expect(revertedBar3.staffText).toBeUndefined();
    expect(revertedBar3.voices[0][0].staffText).toBeUndefined();
  });
});
