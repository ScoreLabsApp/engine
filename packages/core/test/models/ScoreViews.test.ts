import { describe, expect, it } from 'vitest';

import { PRESET_INSTRUMENTS } from '../../src/models/Instrument.js';
import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Part } from '../../src/models/Part.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Score, ScoreJSON } from '../../src/models/Score.js';
import { Staff } from '../../src/models/Staff.js';
import { Clef, Duration } from '../../src/models/types.js';
import { SCORE_VIEW_ID } from '../../src/types/ScoreView.js';
import { ViewMode } from '../../src/types/ViewMode.js';

function makePart(name: string, instrumentKey: string): Part {
  return new Part(
    name,
    [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ],
    undefined,
    PRESET_INSTRUMENTS[instrumentKey],
  );
}

/** Six parts across three families — enough for default groups to be offered. */
function makeOrchestralScore(): Score {
  return new Score('Sym', 'C', { fifths: 0 }, [
    makePart('Flute', 'flute'),
    makePart('Clarinet', 'clarinet'),
    makePart('Horn', 'french-horn'),
    makePart('Trumpet', 'trumpet'),
    makePart('Violin', 'violin'),
    makePart('Cello', 'cello'),
  ]);
}

describe('Part identity', () => {
  it('gives every part a distinct id', () => {
    const a = makePart('Flute', 'flute');
    const b = makePart('Flute', 'flute');
    expect(a.id).toBeTruthy();
    expect(a.id).not.toBe(b.id);
  });

  it('keeps the id across edits and renames', () => {
    const part = makePart('Flute', 'flute');
    expect(part.withName('Piccolo').id).toBe(part.id);
    expect(part.transpose(2).id).toBe(part.id);
    expect(part.withInstrument(PRESET_INSTRUMENTS.oboe).id).toBe(part.id);
  });

  it('round-trips the id through JSON', () => {
    const part = makePart('Flute', 'flute');
    expect(Part.fromJSON(part.toJSON()).id).toBe(part.id);
  });
});

describe('Score.getViews', () => {
  it('offers the full score, family groups and one view per part', () => {
    const score = makeOrchestralScore();
    const views = score.getViews();

    expect(views[0]).toMatchObject({ id: SCORE_VIEW_ID, kind: 'score' });
    expect(views.filter((v) => v.kind === 'group').map((v) => v.name)).toEqual([
      'Woodwinds',
      'Brass',
      'Strings',
    ]);
    expect(views.filter((v) => v.kind === 'part').map((v) => v.id)).toEqual(
      score.parts.map((p) => p.id),
    );
  });

  it('uses each part id as its own view id', () => {
    const score = makeOrchestralScore();
    const flute = score.parts[0];
    expect(score.getView(flute.id)).toMatchObject({ kind: 'part', partIds: [flute.id] });
  });

  it('does not invent groups for a small score', () => {
    const duet = new Score('Duet', 'C', { fifths: 0 }, [
      makePart('Voice', 'flute'),
      makePart('Piano', 'piano'),
    ]);
    expect(duet.getViews().filter((v) => v.kind === 'group')).toHaveLength(0);
  });

  it('lets a saved group override the derived family one', () => {
    const score = makeOrchestralScore();
    const strings = score.getViews().find((v) => v.name === 'Strings')!;
    const edited = score.withView({
      ...strings,
      name: 'Rhythm section',
      partIds: [score.parts[4].id],
    });

    const view = edited.getView(strings.id)!;
    expect(view.name).toBe('Rhythm section');
    expect(view.partIds).toEqual([score.parts[4].id]);
  });

  it('keeps groups the user invented', () => {
    const score = makeOrchestralScore();
    const custom = {
      id: 'my-group',
      kind: 'group' as const,
      name: 'Soloists',
      partIds: [score.parts[0].id, score.parts[4].id],
      noteSize: 'auto' as const,
    };

    expect(
      score
        .withView(custom)
        .getViews()
        .find((v) => v.id === 'my-group'),
    ).toMatchObject({
      name: 'Soloists',
    });
  });

  it('marks a derived name so the interface may translate it, and stops once renamed', () => {
    const score = makeOrchestralScore();
    const strings = score.getViews().find((v) => v.id === 'family-string')!;
    expect(strings.isDefaultName).toBe(true);

    const renamed = score.withView({ ...strings, name: 'Cordes' });
    expect(renamed.getView('family-string')?.isDefaultName).toBe(false);
    // The render-time hint must never reach the file.
    expect(renamed.scoreViews.items[0]).not.toHaveProperty('isDefaultName');
  });

  it('forgets a customised view on withoutView, reverting to the default', () => {
    const score = makeOrchestralScore();
    const strings = score.getViews().find((v) => v.name === 'Strings')!;
    const reverted = score.withView({ ...strings, name: 'Renamed' }).withoutView(strings.id);

    expect(reverted.getView(strings.id)?.name).toBe('Strings');
  });
});

describe('Score.partIndicesForView', () => {
  it('resolves a group to its parts, in score order', () => {
    const score = makeOrchestralScore();
    const brass = score.getViews().find((v) => v.name === 'Brass')!;
    expect(score.partIndicesForView(brass.id)).toEqual([2, 3]);
  });

  it('shows everything for the score view and for an unknown one', () => {
    const score = makeOrchestralScore();
    expect(score.partIndicesForView(SCORE_VIEW_ID)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(score.partIndicesForView('nope')).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('falls back to the whole score when a group has lost every part', () => {
    const score = makeOrchestralScore().withView({
      id: 'ghosts',
      kind: 'group',
      partIds: ['deleted-part'],
    });
    expect(score.partIndicesForView('ghosts')).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('finds the view matching a hand-picked selection', () => {
    const score = makeOrchestralScore();
    const brass = score.getViews().find((v) => v.name === 'Brass')!;

    expect(score.findViewByPartIndices([2, 3])).toBe(brass.id);
    expect(score.findViewByPartIndices([0])).toBe(score.parts[0].id);
    expect(score.findViewByPartIndices([0, 1, 2, 3, 4, 5])).toBe(SCORE_VIEW_ID);
    expect(score.findViewByPartIndices([0, 5])).toBeUndefined();
  });
});

describe('views serialisation', () => {
  it('omits the views block entirely for an untouched score', () => {
    expect(makeOrchestralScore().toJSON().views).toBeUndefined();
  });

  it('round-trips customised views and the active one', () => {
    const score = makeOrchestralScore();
    const flute = score.parts[0];
    const customised = score
      .withView({ id: flute.id, kind: 'part', partIds: [flute.id], noteSize: 9, layout: {} })
      .withActiveViewId(flute.id);

    const json = customised.toJSON();
    expect(json.views?.activeId).toBe(flute.id);

    const reloaded = Score.fromJSON(json);
    expect(reloaded.getView(flute.id)?.noteSize).toBe(9);
    expect(reloaded.scoreViews.activeId).toBe(flute.id);
  });

  it('round-trips the view mode the score was saved in', () => {
    const json = makeOrchestralScore().withViewMode(ViewMode.Scroll).toJSON();
    expect(json.views?.viewMode).toBe('scroll');
    expect(Score.fromJSON(json).scoreViews.viewMode).toBe(ViewMode.Scroll);
  });

  it('does not save the experiences, or a mode it does not know', () => {
    const score = makeOrchestralScore();
    expect(score.withViewMode(ViewMode.Maestro).toJSON().views).toBeUndefined();
    expect(score.withViewMode(ViewMode.Scroll).withViewMode(undefined).toJSON().views).toBe(
      undefined,
    );

    const json = { ...score.toJSON(), views: { items: [], viewMode: 'sideways' } };
    expect(Score.fromJSON(json as ScoreJSON).scoreViews.viewMode).toBeUndefined();
  });

  it('drops layout keys a view is not allowed to override', () => {
    const score = Score.fromJSON({
      title: 'T',
      composer: 'C',
      keySignature: { fifths: 0 },
      parts: [makePart('Flute', 'flute').toJSON()],
      views: {
        items: [
          {
            id: 'g',
            kind: 'group',
            partIds: [],
            // `musicFont` and `scoreType` belong to the score, not to a way of viewing it.
            layout: { staffLineSpacing: 9, musicFont: 'Jazz', scoreType: 'kids' },
          },
        ],
      },
    } as unknown as ScoreJSON);

    expect(score.getView('g')?.layout).toEqual({ staffLineSpacing: 9 });
  });

  it('ignores a malformed views block rather than throwing', () => {
    const json = {
      title: 'T',
      composer: 'C',
      keySignature: { fifths: 0 },
      parts: [makePart('Flute', 'flute').toJSON()],
      views: { items: [null, 42, { kind: 'group' }] },
    } as unknown as ScoreJSON;

    expect(Score.fromJSON(json).scoreViews.items).toEqual([]);
  });

  describe('Concert pitch transposition', () => {
    it('transposes Bb Clarinet into concert pitch with proper flat spelling in G minor', () => {
      // Clarinet written in 0 fifths with written C5 (sounding Bb4)
      const c5 = new Note(Duration.Quarter, new Pitch(72, 0, 0, 5)); // C5
      const mClarinet = new Measure([[new NoteSet([c5])]], { fifths: 0 });
      const staff = new Staff(Clef.Treble, [mClarinet]);
      const part = new Part('Clarinet', [staff], undefined, PRESET_INSTRUMENTS.clarinet);

      // Transpose by clarinet's transposition (-2 semitones)
      const concertPart = part.transpose(-2);
      const concertMeasure = concertPart.staves[0].measures[0];

      // Key signature 0 shifted by -2 semitones (-14 fifths -> -2 fifths = 2 flats)
      expect(concertMeasure.keySignature?.fifths).toBe(-2);

      // Note should be Bb4 (step: 6 = B, alter: -1 = flat, octave: 4, midi: 70)
      const note = concertMeasure.voices[0][0].notes[0];
      expect(note.pitch?.midiNumber).toBe(70);
      expect(note.pitch?.step).toBe(6); // B
      expect(note.pitch?.alter).toBe(-1); // flat (not A#)
      expect(note.pitch?.octave).toBe(4);
    });

    it('transposes F Horn into concert pitch with proper flat spelling in G minor', () => {
      // Horn written in -1 fifth (F major) with written F4 (sounding Bb3)
      const f4 = new Note(Duration.Quarter, new Pitch(65, 3, 0, 4)); // F4
      const mHorn = new Measure([[new NoteSet([f4])]], { fifths: -1 });
      const staff = new Staff(Clef.Treble, [mHorn]);
      const part = new Part('Horn', [staff], undefined, PRESET_INSTRUMENTS['french-horn']);

      // Transpose by horn's transposition (-7 semitones)
      const concertPart = part.transpose(-7);
      const concertMeasure = concertPart.staves[0].measures[0];

      // Key signature -1 shifted by -7 semitones (-50 fifths -> -2 fifths = 2 flats)
      expect(concertMeasure.keySignature?.fifths).toBe(-2);

      // Note should be Bb3 (step: 6 = B, alter: -1 = flat, octave: 3, midi: 58)
      const note = concertMeasure.voices[0][0].notes[0];
      expect(note.pitch?.midiNumber).toBe(58);
      expect(note.pitch?.step).toBe(6); // B
      expect(note.pitch?.alter).toBe(-1); // flat
      expect(note.pitch?.octave).toBe(3);
    });
  });
});
