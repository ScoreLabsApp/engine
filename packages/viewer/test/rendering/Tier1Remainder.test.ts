import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
  timeSignatureNumerator,
  withBeatGroups,
} from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
  global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
  global.Element = dom.window.Element as unknown as typeof Element;
  global.Document = dom.window.Document as unknown as typeof Document;
  global.Node = dom.window.Node as unknown as typeof Node;
});

const quarter = (midi = 60) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);

function scoreOf(measures: Measure[]): Score {
  return new Score(
    'T1',
    '',
    { fifths: 0 },
    [new Part('Piano', [new Staff(Clef.Treble, measures)])],
    120,
    Duration.Quarter,
  );
}

function render(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const fill = vi.spyOn(ctx, 'fill');
  const fillText = vi.spyOn(ctx, 'fillText');
  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  return { fills: fill.mock.calls.length, texts: fillText.mock.calls.map((c) => String(c[0])) };
}

describe('additive time signatures', () => {
  it('prints the groups as the numerator', () => {
    expect(timeSignatureNumerator({ beats: 5, beatType: 8, beatGroups: [3, 2] })).toBe('3+2');
    expect(timeSignatureNumerator({ beats: 4, beatType: 4 })).toBe('4');
  });

  it('keeps beats equal to the sum of the groups', () => {
    // Bar-length validation, playback and beaming all measure from `beats`, so
    // a grouping that disagreed would make bars that look right and never fill.
    const ts = withBeatGroups({ beats: 4, beatType: 8 }, [2, 2, 3]);
    expect(ts.beats).toBe(7);
    expect(ts.beatGroups).toEqual([2, 2, 3]);
  });

  it('drops a grouping of fewer than two parts', () => {
    expect(withBeatGroups({ beats: 4, beatType: 4 }, [4]).beatGroups).toBeUndefined();
    expect(
      withBeatGroups({ beats: 4, beatType: 4, beatGroups: [2, 2] }).beatGroups,
    ).toBeUndefined();
  });

  it('round-trips through MusicXML as <beats>3+2</beats>', () => {
    const score = new Score(
      'Additive',
      '',
      { fifths: 0 },
      [new Part('Piano', [new Staff(Clef.Treble, [new Measure([[quarter()]], { fifths: 0 })])])],
      120,
      Duration.Quarter,
    ).withTimeSignature(withBeatGroups({ beats: 5, beatType: 8 }, [3, 2]));

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<beats>3+2</beats>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.timeSignature.beatGroups).toEqual([3, 2]);
    expect(reimported.timeSignature.beats).toBe(5);
  });
});

describe('figured bass', () => {
  const figured = () =>
    scoreOf([new Measure([[quarter(48).withFiguredBass(['6', '4'])]], { fifths: 0 })]);

  it('draws each figure', () => {
    const texts = render(figured()).texts;
    expect(texts).toContain('6');
    expect(texts).toContain('4');
  });

  it('round-trips through JSON', () => {
    const note = new Note(Duration.Quarter, new Pitch(48)).withFiguredBass(['#6']);
    expect(Note.fromJSON(JSON.parse(JSON.stringify(note.toJSON()))).figuredBass).toEqual(['#6']);
  });

  it('round-trips through MusicXML, splitting the accidental into a prefix', () => {
    const score = scoreOf([
      new Measure([[quarter(48).withFiguredBass(['#6', '4'])]], { fifths: 0 }),
    ]);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<figured-bass>');
    expect(xml).toContain('<prefix>sharp</prefix>');
    expect(xml).toContain('<figure-number>6</figure-number>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.figuredBass).toEqual(['#6', '4']);
  });
});

describe('rhythm slashes', () => {
  /** Where each notehead was drawn, from the translate calls drawNotehead makes. */
  function noteheadYs(score: Score): number[] {
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    const translate = vi.spyOn(ctx, 'translate');
    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
    return translate.mock.calls.map((c) => Number(c[1]));
  }

  it('puts every slash on one line, unlike the pitches it replaces', () => {
    // Four different pitches: normally four different heights, as slashes one.
    const notes = [[quarter(60), quarter(64), quarter(67), quarter(72)]];
    const plain = scoreOf([new Measure(notes, { fifths: 0 })]);
    const slashed = scoreOf([new Measure(notes, { fifths: 0 }).withSlashNotation(true)]);

    expect(new Set(noteheadYs(slashed)).size).toBeLessThan(new Set(noteheadYs(plain)).size);
  });

  it('keeps the rhythm — a shorter note still gets its flag', () => {
    // Slash notation hides the pitch, not the rhythm; without stems and flags a
    // quarter and an eighth would be indistinguishable.
    const quarters = scoreOf([
      new Measure([[quarter(60), quarter(60), quarter(60), quarter(60)]], {
        fifths: 0,
      }).withSlashNotation(true),
    ]);
    const eighths = scoreOf([
      new Measure(
        [Array.from({ length: 8 }, () => new NoteSet([new Note(Duration.Eighth, new Pitch(60))]))],
        { fifths: 0 },
      ).withSlashNotation(true),
    ]);

    expect(render(eighths).fills).toBeGreaterThan(render(quarters).fills);
  });

  it('keeps the pitches in the model, so the bar can be switched back', () => {
    const notes = [[quarter(60), quarter(64), quarter(67), quarter(72)]];
    const slashed = scoreOf([new Measure(notes, { fifths: 0 }).withSlashNotation(true)]);

    expect(slashed.parts[0].staves[0].measures[0].voices[0]).toHaveLength(4);
    expect(slashed.parts[0].staves[0].measures[0].voices[0][1].notes[0].pitch?.midiNumber).toBe(64);
  });

  it('round-trips through JSON', () => {
    const m = new Measure([[quarter()]], { fifths: 0 }).withSlashNotation(true);
    expect(Measure.fromJSON(JSON.parse(JSON.stringify(m.toJSON()))).slashNotation).toBe(true);
  });

  it('survives an unrelated edit to the measure', () => {
    const m = new Measure([[quarter()]], { fifths: 0 })
      .withSlashNotation(true)
      .withStaffText('vamp');
    expect(m.slashNotation).toBe(true);
  });
});

describe('two-note tremolo', () => {
  const paired = () =>
    scoreOf([
      new Measure(
        [
          [
            quarter(60).withTremoloSpan({ beams: 3, placement: 'start' }),
            quarter(67).withTremoloSpan({ beams: 3, placement: 'stop' }),
          ],
        ],
        { fifths: 0 },
      ),
    ]);

  it('draws beams between the two stems', () => {
    const plain = scoreOf([new Measure([[quarter(60), quarter(67)]], { fifths: 0 })]);
    expect(render(paired()).fills).toBeGreaterThan(render(plain).fills);
  });

  it('round-trips through MusicXML as <tremolo type="start">', () => {
    const xml = MusicXMLExporter.export(paired());
    expect(xml).toContain('<tremolo type="start">3</tremolo>');
    expect(xml).toContain('<tremolo type="stop">3</tremolo>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];
    expect(voice[0].notes[0].tremoloSpan).toEqual({ beams: 3, placement: 'start' });
    expect(voice[1].notes[0].tremoloSpan).toEqual({ beams: 3, placement: 'stop' });
  });

  it('is not confused with a single-stem tremolo', () => {
    // `type="start"` used to be imported as a single-stem measured tremolo,
    // which is a different notation entirely.
    const reimported = Score.fromJSON(
      new MusicXMLParser().parse(MusicXMLExporter.export(paired())),
    );
    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.ornament).toBeUndefined();
  });
});
