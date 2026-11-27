import { describe, expect, it } from 'vitest';

import { printsKeySignature, withKeylessStaves } from '../../layouts/KeylessStaves';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import {
  Accidental,
  Clef,
  Duration,
  InstrumentPreset,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
} from '../../models/types';

const D_MAJOR = { fifths: 2 };
// F sharp 3 and A 2: the two drums of a timpani part in D.
const fSharp = () => new NoteSet([new Note(Duration.Half, new Pitch(54, 3, 1, 3))]);
const a = () => new NoteSet([new Note(Duration.Half, new Pitch(45, 5, 0, 2))]);

function score(): Score {
  const bars = () => [0, 1].map(() => new Measure([[fSharp(), a()]]));
  const violin = new Part(
    'Violin',
    [new Staff(Clef.Bass, bars())],
    '',
    PRESET_INSTRUMENTS[InstrumentPreset.Violin],
  );
  const timpani = new Part(
    'Timpani',
    [new Staff(Clef.Bass, bars())],
    '',
    PRESET_INSTRUMENTS[InstrumentPreset.Timpani],
  );
  return new Score('K', '', D_MAJOR, [violin, timpani]);
}

describe('timpani are printed without a key signature', () => {
  it('knows which instruments print a key', () => {
    expect(printsKeySignature(PRESET_INSTRUMENTS[InstrumentPreset.Timpani])).toBe(false);
    expect(printsKeySignature(PRESET_INSTRUMENTS[InstrumentPreset.Violin])).toBe(true);
    expect(printsKeySignature(PRESET_INSTRUMENTS[InstrumentPreset.Xylophone])).toBe(true);
  });

  it('draws the key on the violin and none on the timpani', () => {
    const layout = calculateScoreLayout(score());
    const [violin, timpani] = layout.pages[0].systemLayouts[0].staffLayouts;

    expect(violin.preMeasureLayout.preMeasure.keySignature?.fifths).toBe(2);
    expect(timpani.preMeasureLayout.preMeasure.keySignature?.fifths ?? 0).toBe(0);
    expect(timpani.preMeasureLayout.keySigX).toBeUndefined();
  });

  it('writes the sharp on the timpani’s F sharp, which the violin’s key already carries', () => {
    const layout = calculateScoreLayout(score());
    const [violin, timpani] = layout.pages[0].systemLayouts[0].staffLayouts;
    const firstHead = (staff: typeof violin) =>
      staff.measureLayouts[0].noteLayouts[0].noteheadLayouts[0];

    expect(firstHead(timpani).resolvedAccidental).toBe(Accidental.Sharp);
    expect(firstHead(violin).resolvedAccidental ?? null).toBeNull();
  });

  it('drops a key change on the timpani, and leaves the score itself alone', () => {
    const changing = score();
    const withChange = changing.replaceStaff(
      1,
      0,
      changing.parts[1].staves[0].withMeasures(
        changing.parts[1].staves[0].measures.map((m, i) =>
          i === 1 ? m.withKeySignature({ fifths: -1 }) : m,
        ),
      ),
    );
    const shown = withKeylessStaves(withChange);

    expect(shown.parts[1].staves[0].measures[1].keySignature).toBeUndefined();
    expect(withChange.parts[1].staves[0].measures[1].keySignature?.fifths).toBe(-1);
    // Asked twice, the same view — so a re-layout reuses what it can.
    expect(withKeylessStaves(withChange)).toBe(shown);
  });
});
