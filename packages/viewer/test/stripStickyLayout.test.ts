import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LAYOUT_CONFIG,
  calculateScoreLayout,
  computeStripStickyMetrics,
  computeStripStickyStaffStates,
  resolveLayoutConfig,
} from '../layouts';

function makeNoteMeasure(opts?: {
  clef?: Clef;
  keyFifths?: number;
  beats?: number;
  beatType?: number;
}): Measure {
  const note = new Note(Duration.Whole, new Pitch(0, 4));
  let measure = new Measure([[new NoteSet([note])]]);
  if (opts?.clef) measure = measure.withClef(opts.clef);
  if (opts?.keyFifths !== undefined) measure = measure.withKeySignature({ fifths: opts.keyFifths });
  if (opts?.beats !== undefined && opts?.beatType !== undefined) {
    measure = measure.withTimeSignature({
      beats: opts.beats,
      beatType: opts.beatType,
      symbol: 'normal',
    });
  }
  return measure;
}

function buildMultiPartScore(): Score {
  const violinMeasures = [
    makeNoteMeasure(),
    makeNoteMeasure(),
    makeNoteMeasure({ clef: Clef.Alto, keyFifths: 2, beats: 3, beatType: 4 }),
    makeNoteMeasure(),
  ];
  const celloMeasures = [
    makeNoteMeasure(),
    makeNoteMeasure(),
    makeNoteMeasure({ keyFifths: 2 }),
    makeNoteMeasure(),
  ];

  const violin = new Part('Violin', [new Staff(Clef.Treble, violinMeasures)], 'Vln.');
  const cello = new Part('Cello', [new Staff(Clef.Bass, celloMeasures)], 'Vc.');

  return new Score('Duo', 'Tester', { fifths: 0 }, [violin, cello]).setInitialTimeSignature({
    beats: 4,
    beatType: 4,
    symbol: 'normal',
  });
}

describe('StripStickyLayout', () => {
  it('tracks active clef, key signature and time signature across mid-score changes', () => {
    const score = buildMultiPartScore();
    const config = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      stripMode: true,
      pageless: true,
    });
    const layout = calculateScoreLayout(score, config);
    const system = layout.pages[0].systemLayouts[0];
    const m2 = system.staffLayouts[0].measureLayouts[2];

    // Before measure 2 (opening signatures)
    const before = computeStripStickyStaffStates(score, system, m2.x - 1);
    expect(before[0].clef).toBe(Clef.Treble);
    expect(before[0].keySignature?.fifths).toBe(0);
    expect(before[0].timeSignature?.beats).toBe(4);
    expect(before[1].clef).toBe(Clef.Bass);
    expect(before[1].keySignature?.fifths).toBe(0);

    // At/past measure 2 (changed clef, key and time signature)
    const after = computeStripStickyStaffStates(score, system, m2.x + 1);
    expect(after[0].clef).toBe(Clef.Alto);
    expect(after[0].keySignature?.fifths).toBe(2);
    expect(after[0].timeSignature?.beats).toBe(3);
    expect(after[0].timeSignature?.beatType).toBe(4);
    expect(after[1].clef).toBe(Clef.Bass);
    expect(after[1].keySignature?.fifths).toBe(2);
  });

  it('includes abbreviated part names by default and hides them when hideStripStickyPartNames is true', () => {
    const score = buildMultiPartScore();
    const baseConfig = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      stripMode: true,
      pageless: true,
    });
    const layout = calculateScoreLayout(score, baseConfig);
    const system = layout.pages[0].systemLayouts[0];

    const withNames = computeStripStickyMetrics(score, system, baseConfig, 0);
    expect(withNames).not.toBeNull();
    expect(withNames!.showPartNames).toBe(true);
    expect(withNames!.partLabels.get(0)).toBe('Vln.');
    expect(withNames!.partLabels.get(1)).toBe('Vc.');

    const hiddenConfig = resolveLayoutConfig({
      ...baseConfig,
      hideStripStickyPartNames: true,
    });
    const withoutNames = computeStripStickyMetrics(score, system, hiddenConfig, 0);
    expect(withoutNames).not.toBeNull();
    expect(withoutNames!.showPartNames).toBe(false);
    expect(withoutNames!.partLabels.size).toBe(0);
    expect(withoutNames!.systemStartX).toBeLessThan(withNames!.systemStartX);
    expect(withoutNames!.width).toBeLessThan(withNames!.width);
  });

  it('respects partNameDisplay: never even when hideStripStickyPartNames is false', () => {
    const score = buildMultiPartScore();
    const config = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      stripMode: true,
      pageless: true,
      partNameDisplay: 'never',
      hideStripStickyPartNames: false,
    });
    const layout = calculateScoreLayout(score, config);
    const system = layout.pages[0].systemLayouts[0];

    const metrics = computeStripStickyMetrics(score, system, config, 0);
    expect(metrics).not.toBeNull();
    expect(metrics!.showPartNames).toBe(false);
  });

  it('omits key signature on percussion staves', () => {
    const drums = new Part('Drums', [new Staff(Clef.Percussion, [makeNoteMeasure()])], 'Dr.');
    const score = new Score('Beat', 'Tester', { fifths: 3 }, [drums]).setInitialTimeSignature({
      beats: 4,
      beatType: 4,
      symbol: 'normal',
    });
    const config = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      stripMode: true,
      pageless: true,
    });
    const layout = calculateScoreLayout(score, config);
    const system = layout.pages[0].systemLayouts[0];

    const states = computeStripStickyStaffStates(score, system, 0);
    expect(states[0].clef).toBe(Clef.Percussion);
    expect(states[0].keySignature).toBeUndefined();
    expect(states[0].timeSignature?.beats).toBe(4);
  });
});
