import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { measureHasCueVoice, toggleMeasureCueNotes } from '../../src/utils/scoreUtils';

describe('Automatic Cue Note Generation (CUE-GEN, Behind Bars pp. 564–570)', () => {
  it('exposes cueNotesGen toggle button in the Note Palette under measures', () => {
    const hasCueInSubmenu = paletteSubmenus.measures.some((s) => s.items.includes('cueNotesGen'));
    expect(hasCueInSubmenu).toBe(true);

    const cueBtn = paletteButtons.measures.find((b) => b.id === 'cueNotesGen');
    expect(cueBtn).toBeDefined();
    expect(cueBtn?.actionKey).toBe('onCueNotesToggle');
    expect(cueBtn?.isToggle).toBe(true);
    expect(cueBtn?.toggleKey).toBe('hasCueNotes');
  });

  it('automatically generates a cue voice from another sounding part with source instrument label and removes it when toggled off', () => {
    const fluteMeasure = new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(72))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(74))]),
        new NoteSet([new Note(Duration.Half, new Pitch(76))]),
      ],
    ]);
    const oboeMeasure = new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]);

    const flutePart = new Part('Flute', [new Staff(Clef.Treble, [fluteMeasure])], 'Fl.');
    const oboePart = new Part('Oboe', [new Staff(Clef.Treble, [oboeMeasure])], 'Ob.');

    const score = new Score('Cue Test', 'Composer', { fifths: 0 }, [flutePart, oboePart], 120);

    expect(measureHasCueVoice(score.parts[1].staves[0].measures[0])).toBe(false);

    // Toggle on cue notes on Oboe (partIndex = 1, staffIndex = 0, measureIndex = 0)
    const withCue = toggleMeasureCueNotes(score, 1, 0, 0, true);
    const oboeBarWithCue = withCue.parts[1].staves[0].measures[0];

    expect(measureHasCueVoice(oboeBarWithCue)).toBe(true);
    expect(oboeBarWithCue.voices).toHaveLength(2);
    // Voice 0 remains the whole-bar rest in Oboe (Behind Bars p. 565)
    expect(oboeBarWithCue.voices[0][0].isRest).toBe(true);
    // Voice 1 is the generated cue voice from Flute, marked isCue: true with 'Fl.' label
    expect(oboeBarWithCue.voices[1]).toHaveLength(3);
    expect(oboeBarWithCue.voices[1].every((ns) => ns.isCue)).toBe(true);
    expect(oboeBarWithCue.voices[1].map((ns) => ns.notes[0].pitch?.midiNumber)).toEqual([
      72, 74, 76,
    ]);
    expect(oboeBarWithCue.staffText).toBe('Fl.');

    // Toggle off cue notes — removes the cue voice and clears the cue label
    const withoutCue = toggleMeasureCueNotes(withCue, 1, 0, 0, false);
    const oboeBarCleared = withoutCue.parts[1].staves[0].measures[0];
    expect(measureHasCueVoice(oboeBarCleared)).toBe(false);
    expect(oboeBarCleared.voices).toHaveLength(1);
    expect(oboeBarCleared.staffText).toBeUndefined();
  });
});
