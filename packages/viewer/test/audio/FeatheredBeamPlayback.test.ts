import { describe, expect, it } from 'vitest';

import { buildPerformance } from '../../audio/performance/buildPerformance';
import { computeVoicePlaybackDurations } from '../../audio/performance/spans';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';

describe('Feathered Beam Duration Playback (FTH-PLAY, Behind Bars p. 158)', () => {
  it('exposes beamFanAccel and beamFanRit in the Note Palette under noteProperties beaming', () => {
    const beamSubmenu = paletteSubmenus.engraving.find((s) => s.id === 'beaming');
    expect(beamSubmenu).toBeDefined();
    expect(beamSubmenu?.items).toContain('beamFanAccel');
    expect(beamSubmenu?.items).toContain('beamFanRit');

    const accelBtn = paletteButtons.note.find((b) => b.id === 'beamFanAccel');
    const ritBtn = paletteButtons.note.find((b) => b.id === 'beamFanRit');
    expect(accelBtn).toBeDefined();
    expect(ritBtn).toBeDefined();
  });

  it('progressively shortens note durations for accel and lengthens for rit while preserving total group duration', () => {
    const accelVoice = [60, 62, 64, 65].map(
      (midi) =>
        new NoteSet([
          new Note(Duration.Eighth, new Pitch(midi)).copyWith({
            beamGroup: 1,
            beamFan: 'accel',
          }),
        ]),
    );
    const accelDurs = computeVoicePlaybackDurations(accelVoice);
    expect(accelDurs).toHaveLength(4);
    expect(accelDurs[0]).toBeGreaterThan(accelDurs[1]);
    expect(accelDurs[1]).toBeGreaterThan(accelDurs[2]);
    expect(accelDurs[2]).toBeGreaterThan(accelDurs[3]);
    expect(accelDurs.reduce((s, d) => s + d, 0)).toBeCloseTo(2.0, 5);

    const ritVoice = [60, 62, 64, 65].map(
      (midi) =>
        new NoteSet([
          new Note(Duration.Eighth, new Pitch(midi)).copyWith({
            beamGroup: 2,
            beamFan: 'rit',
          }),
        ]),
    );
    const ritDurs = computeVoicePlaybackDurations(ritVoice);
    expect(ritDurs).toHaveLength(4);
    expect(ritDurs[0]).toBeLessThan(ritDurs[1]);
    expect(ritDurs[1]).toBeLessThan(ritDurs[2]);
    expect(ritDurs[2]).toBeLessThan(ritDurs[3]);
    expect(ritDurs.reduce((s, d) => s + d, 0)).toBeCloseTo(2.0, 5);
  });

  it('compiles feathered beam onsets into buildPerformance with accelerating inter-onset intervals', () => {
    const accelVoice = [
      ...[60, 62, 64, 65].map(
        (midi) =>
          new NoteSet([
            new Note(Duration.Eighth, new Pitch(midi)).copyWith({
              beamGroup: 1,
              beamFan: 'accel',
            }),
          ]),
      ),
      new NoteSet([new Note(Duration.Half, new Pitch(67))]),
    ];

    const measure = new Measure([accelVoice]);
    const score = new Score(
      'Feathered Playback Test',
      'Composer',
      { fifths: 0 },
      [new Part('Flute', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const perf = buildPerformance(score);
    expect(perf.notes).toHaveLength(5);

    const ioi0 = perf.notes[1].startSec - perf.notes[0].startSec;
    const ioi1 = perf.notes[2].startSec - perf.notes[1].startSec;
    const ioi2 = perf.notes[3].startSec - perf.notes[2].startSec;
    const ioi3 = perf.notes[4].startSec - perf.notes[3].startSec;

    expect(ioi0).toBeGreaterThan(ioi1);
    expect(ioi1).toBeGreaterThan(ioi2);
    expect(ioi2).toBeGreaterThan(ioi3);
    // The 5th note (half note on beat 3) still starts at ~1.0s (2 quarter notes at 120 BPM)
    expect(perf.notes[4].startSec).toBeCloseTo(1.0, 1);
  });
});
