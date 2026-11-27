import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

const eighth = (midi: number, beamGroup?: number, crossStaff?: 'up' | 'down') => {
  const note = new Note(Duration.Eighth, new Pitch(midi)).withCrossStaff(crossStaff);
  if (beamGroup !== undefined) (note as { beamGroup?: number }).beamGroup = beamGroup;
  return new NoteSet([note]);
};

const wholeRest = () => new NoteSet([new Note(Duration.Whole, undefined, true)]);

function createPianoScore(crossNote2: boolean = true): Score {
  const trebleNotes = [
    eighth(64, 1),
    eighth(67, 1),
    eighth(71, 1, crossNote2 ? 'down' : undefined),
    eighth(74, 1),
  ];
  const trebleStaff = new Staff(Clef.Treble, [
    new Measure([trebleNotes], { fifths: 0 }, Clef.Treble),
  ]);
  const bassStaff = new Staff(Clef.Bass, [new Measure([[wholeRest()]], { fifths: 0 }, Clef.Bass)]);

  return new Score(
    'Piano',
    '',
    { fifths: 0 },
    [new Part('Piano', [trebleStaff, bassStaff])],
    120,
    Duration.Quarter,
  );
}

describe('CrossStaffLayout', () => {
  it('routes crossStaff down notes to the staff below with target clef and Y', () => {
    const score = createPianoScore(true);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    const system = layout.pages[0].systemLayouts[0];
    const trebleStaffLayout = system.staffLayouts[0];
    const bassStaffLayout = system.staffLayouts[1];

    // Home treble staff should have 3 notes (note 0, 1, 3)
    expect(trebleStaffLayout.measureLayouts[0].noteLayouts.length).toBe(3);
    // Destination bass staff should now have 2 items: the whole rest + the cross-staff note (note 2)
    expect(bassStaffLayout.measureLayouts[0].noteLayouts.length).toBe(2);

    const crossNoteLayout = bassStaffLayout.measureLayouts[0].noteLayouts.find(
      (nl) => nl.noteSet.crossStaff === 'down',
    );
    expect(crossNoteLayout).toBeDefined();
    // Verify it retained home staff index so editor/interactor can map it back
    expect(crossNoteLayout?.staffIndex).toBe(0);

    // Verify it was rendered with the bass clef staff coordinate system:
    // It should sit between the staves (closer to bass staff top)
    expect(crossNoteLayout!.y).toBeGreaterThan(trebleStaffLayout.y);
    expect(crossNoteLayout!.y).toBeLessThan(bassStaffLayout.y + bassStaffLayout.height);

    // Verify beam group detection in ScoreRenderer
    const renderer = new ScoreRenderer(
      {} as unknown as CanvasRenderingContext2D,
      DEFAULT_LAYOUT_CONFIG,
    );
    const crossStaffGroups = (
      renderer as unknown as { crossStaffBeamGroups: (sl: typeof system) => Set<number> }
    ).crossStaffBeamGroups(system);

    expect(crossStaffGroups.has(1)).toBe(true);
  });
});
