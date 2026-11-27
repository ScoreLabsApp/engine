import {
  Articulation,
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  Ornament,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    url: 'http://localhost',
  });
  global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
  global.Element = dom.window.Element as unknown as typeof Element;
  global.Document = dom.window.Document as unknown as typeof Document;
  global.Node = dom.window.Node as unknown as typeof Node;
});

function scoreWith(notes: Note[]): Score {
  const part = new Part('Piano', [
    new Staff(Clef.Treble, [
      new Measure([notes.map((n) => new NoteSet([n]))], { fifths: 0 }, Clef.Treble),
    ]),
  ]);
  return new Score('Round trip', '', { fifths: 0 }, [part], 120, Duration.Quarter);
}

const middleC = () => new Note(Duration.Quarter, new Pitch(60, 0, 0, 4));

/**
 * Two whole categories of data used to vanish on export: the roadmap
 * (`roadmapDirections` was never written, so Segno and Coda were lost) and the
 * notehead (`<notehead>` was never written, so every shape came back normal).
 * These are round trips rather than string checks — the point is that the data
 * comes back, not that a particular tag was emitted.
 */
describe('MusicXML round trip', () => {
  it('preserves the roadmap through export and reimport', () => {
    const score = scoreWith([middleC()]).withMeasureMetadata(0, {
      roadmapDirections: ['Segno', 'D.C.', 'Fine'],
    });

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const directions = reimported.measureMetadata[0]?.roadmapDirections ?? [];
    expect(directions).toContain('D.C.');
    expect(directions).toContain('Fine');
    // Segno comes back through the dedicated <segno> element, which the parser
    // normalises with its glyph attached.
    expect(directions.some((d) => d.toLowerCase().includes('segno'))).toBe(true);
  });

  /**
   * The marks the Baroque and analytical vocabularies need, which had no MusicXML of their own
   * until now — a file that carried them lost them on the way out, and a file we wrote could
   * not be read back with them.
   */
  /**
   * A clef changed between a bar's notes stays between them: the bar keeps its own clef, the
   * note it was written at carries the change, and the next bar opens in it.
   */
  it('keeps a clef changed mid-bar where it was written', () => {
    const low = () => new Note(Duration.Quarter, new Pitch(43, 4, 0, 2));
    const high = new Note(Duration.Quarter, new Pitch(64, 2, 0, 4)).copyWith({
      clefBefore: Clef.Treble,
    });
    const part = new Part('Piano', [
      new Staff(Clef.Bass, [
        new Measure(
          [[low(), low(), low(), high].map((n) => new NoteSet([n]))],
          { fifths: 0 },
          Clef.Bass,
        ),
        new Measure([[middleC(), middleC(), middleC(), middleC()].map((n) => new NoteSet([n]))]),
      ]),
    ]);
    const score = new Score('Clefs', '', { fifths: 0 }, [part], 120, Duration.Quarter);

    const back = Score.fromJSON(new MusicXMLParser().parse(MusicXMLExporter.export(score)));
    const [first, second] = back.parts[0].staves[0].measures;

    expect(first.clef).toBe(Clef.Bass);
    expect(first.voices[0].map((ns) => ns.notes[0].clefBefore)).toEqual([
      undefined,
      undefined,
      undefined,
      Clef.Treble,
    ]);
    expect(first.closingClef).toBe(Clef.Treble);
    expect(second.clefAt(0, first.closingClef)).toBe(Clef.Treble);
  });

  /**
   * `<pitch>` under an `<octave-shift>` is the sounding pitch, and `type="down"` is an 8va (the
   * print is displaced down from it). ScoreLabs stores the written pitch.
   */
  it('reads an 8va as written pitch and writes it back as sounding', () => {
    const xml = `<?xml version="1.0"?>
      <score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
        <part id="P1"><measure number="1">
          <attributes><divisions>1</divisions><clef><sign>G</sign><line>2</line></clef></attributes>
          <direction placement="above"><direction-type>
            <octave-shift type="down" size="8" number="1"/></direction-type></direction>
          <note><pitch><step>A</step><octave>6</octave></pitch><duration>4</duration><type>whole</type></note>
          <direction><direction-type><octave-shift type="stop" size="8" number="1"/></direction-type></direction>
        </measure></part>
      </score-partwise>`;

    const score = Score.fromJSON(new MusicXMLParser().parse(xml));
    const note = score.parts[0].staves[0].measures[0].voices[0][0].notes[0];

    expect(note.pitch?.octave).toBe(5);
    expect(note.ottava?.type).toBe('8va');

    const out = MusicXMLExporter.export(score);
    expect(out).toContain('<octave-shift type="down"');
    expect(out).toContain('<octave>6</octave>');
  });

  it('preserves the analytical articulations', () => {
    const marks = [Articulation.SoftAccent, Articulation.Stress, Articulation.Unstress];
    const score = scoreWith(marks.map((m) => middleC().withArticulation(m)));

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];

    marks.forEach((mark, i) => {
      expect(voice[i].notes[0].articulations, mark).toContain(mark);
    });
  });

  it('preserves the Baroque ornaments', () => {
    const ornaments = [Ornament.Schleifer, Ornament.Haydn, Ornament.Tremblement];
    const score = scoreWith(ornaments.map((o) => middleC().withOrnament(o)));

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];

    ornaments.forEach((ornament, i) => {
      expect(voice[i].notes[0].ornament, ornament).toBe(ornament);
    });
  });

  /**
   * A fermata's length is the `<fermata>` element's own text, and the element is a child of
   * `<notations>` — it used to be written inside `<articulations>`, where no other reader
   * looks for it.
   */
  it('preserves a fermata and its length, in the element MusicXML puts it in', () => {
    const shapes = ['normal', 'short', 'long', 'veryLong'] as const;
    const score = scoreWith(
      shapes.map((shape) =>
        middleC()
          .withArticulation(Articulation.Fermata)
          .withFermataShape(shape === 'normal' ? undefined : shape),
      ),
    );

    const xml = MusicXMLExporter.export(score);
    // Inside `<notations>`, never inside `<articulations>`, and never an empty element left
    // behind by the fermata moving out of it.
    expect(xml).not.toMatch(/<articulations>(?:(?!<\/articulations>)[\s\S])*<fermata/);
    expect(xml).not.toContain('<articulations>\n          </articulations>');
    expect(xml).toContain('<fermata>angled</fermata>');
    expect(xml).toContain('<fermata>square</fermata>');
    expect(xml).toContain('<fermata>double-square</fermata>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];

    shapes.forEach((shape, i) => {
      expect(voice[i].notes[0].articulations, shape).toContain(Articulation.Fermata);
      expect(voice[i].notes[0].fermataShape ?? 'normal', shape).toBe(shape);
    });
  });

  it('emits the sound attributes a player needs to take the jump', () => {
    const score = scoreWith([middleC()]).withMeasureMetadata(0, {
      roadmapDirections: ['D.C.', 'To Coda', 'Fine'],
    });

    const xml = MusicXMLExporter.export(score);

    expect(xml).toContain('dacapo="yes"');
    expect(xml).toContain('tocoda="coda"');
    expect(xml).toContain('fine="yes"');
  });

  it('preserves notehead shape through export and reimport', () => {
    const score = scoreWith([middleC().withNotehead(NoteheadShape.Diamond)]);

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.notehead).toBe(NoteheadShape.Diamond);
  });

  it('preserves cluster notehead shape through export and reimport', () => {
    const score = scoreWith([middleC().withNotehead(NoteheadShape.Cluster)]);

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.notehead).toBe(NoteheadShape.Cluster);
  });

  it('preserves a parenthesized notehead through export and reimport', () => {
    const score = scoreWith([middleC().withNoteheadDisplay({ parenthesized: true })]);

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.noteheadDisplay?.parenthesized).toBe(true);
  });

  it('preserves a hidden notehead through export and reimport', () => {
    const score = scoreWith([middleC().withNoteheadDisplay({ hidden: true })]);

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.noteheadDisplay?.hidden).toBe(true);
  });

  /**
   * Nothing mapped the single-stem tremolos, so a note carrying one exported without any
   * `<tremolo>` at all and came back plain. The two-note tremolo was already written; the
   * pair is kept together here so the two notations cannot drift apart again.
   */
  it('preserves a single-stem tremolo through export and reimport', () => {
    const score = scoreWith([middleC().withOrnament(Ornament.Tremolo2)]);

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    expect(xml).toContain('<tremolo type="single">2</tremolo>');
    expect(reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0].ornament).toBe(
      Ornament.Tremolo2,
    );
  });

  it('writes three strokes for a tremolo that names no count', () => {
    const xml = MusicXMLExporter.export(scoreWith([middleC().withOrnament(Ornament.Tremolo)]));

    expect(xml).toContain('<tremolo type="single">3</tremolo>');
  });

  it('preserves a two-note tremolo as a span across its pair', () => {
    const score = scoreWith([
      middleC().withTremoloSpan({ beams: 3, placement: 'start' }),
      middleC().withTremoloSpan({ beams: 3, placement: 'stop' }),
    ]);

    const xml = MusicXMLExporter.export(score);
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];

    expect(voice[0].notes[0].tremoloSpan).toEqual({ beams: 3, placement: 'start' });
    expect(voice[1].notes[0].tremoloSpan).toEqual({ beams: 3, placement: 'stop' });
  });

  it('leaves a note with no tremolo alone', () => {
    expect(MusicXMLExporter.export(scoreWith([middleC()]))).not.toContain('<tremolo');
  });

  it('preserves single vibrato through export and import', () => {
    const score = scoreWith([middleC().withVibrato('single')]);
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<vibrato type="single"/>');
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0].vibrato).toBe('single');
  });

  it('preserves pedal stop through export and import', () => {
    const score = scoreWith([
      middleC().withPedal({ type: 'sustain', placement: 'start', style: 'text' }),
      middleC().withPedal({ type: 'sustain', placement: 'stop', style: 'text' }),
    ]);
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<pedal type="stop"');
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.parts[0].staves[0].measures[0].voices[0][1].notes[0].pedal?.placement).toBe(
      'stop',
    );
  });
  /**
   * How a tuplet is *shown* used to be thrown away on export: `bracket` was hardcoded to
   * "yes" and `show-number` was never written, so a file asking for neither came back with a
   * bracket and a figure over every group. Op. 27's triplets are the case — all 269 of them
   * say `bracket="no" show-number="none"`.
   */
  it('preserves a tuplet asking for no bracket through export and import', () => {
    const triplet = (type: 'start' | 'middle' | 'stop') =>
      new Note(Duration.Eighth, new Pitch(60, 0, 0, 4)).withTuplet({
        actual: 3,
        normal: 2,
        type,
        bracket: 'no',
        showNumber: 'none',
      });
    const score = scoreWith([triplet('start'), triplet('middle'), triplet('stop')]);
    const xml = MusicXMLExporter.export(score);

    expect(xml).toContain('bracket="no"');
    expect(xml).toContain('show-number="none"');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const notes = reimported.parts[0].staves[0].measures[0].voices[0];
    expect(notes[0].notes[0].tuplet?.bracket).toBe('no');
    // The figure on the *first* tuplet of a part is printed whatever the file says, so what
    // comes back is the importer's deliberate override rather than the "none" written out.
    expect(notes[0].notes[0].tuplet?.showNumber).toBe('actual');
  });

  /**
   * `<tuplet>` marks the ends of a group. The model calls the notes between them 'middle',
   * which is not a value MusicXML has, and writing it produced a `<tuplet type="middle"/>`
   * on every inner note — invalid against the DTD.
   */
  it('writes tuplet marks only at the ends of the group', () => {
    const triplet = (type: 'start' | 'middle' | 'stop') =>
      new Note(Duration.Eighth, new Pitch(60, 0, 0, 4)).withTuplet({ actual: 3, normal: 2, type });
    const xml = MusicXMLExporter.export(
      scoreWith([triplet('start'), triplet('middle'), triplet('stop')]),
    );

    expect(xml).not.toContain('type="middle"');
    expect(xml.match(/<tuplet /g)?.length).toBe(2);
    expect(xml.match(/<time-modification>/g)?.length).toBe(3);
  });
});

/**
 * A feathered beam is a `fan` on the group's first `<beam>`. It rides there rather than on
 * every beam because it describes the whole group, which is also how it is read back.
 */
describe('feathered beams', () => {
  it('round-trips the fan on a beamed group', () => {
    const beamed = (midi: number, level: 'begin' | 'continue' | 'end') =>
      new Note(Duration.Eighth, new Pitch(midi)).copyWith({
        beamGroup: 7,
        beamLevels: { 1: level },
        beamFan: 'accel' as const,
      });

    const score = scoreWith([beamed(60, 'begin'), beamed(62, 'continue'), beamed(64, 'end')]);
    const xml = MusicXMLExporter.export(score);

    expect(xml).toContain('<beam number="1" fan="accel">begin</beam>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];

    expect(voice.map((ns) => ns.notes[0].beamFan)).toEqual(['accel', 'accel', 'accel']);
  });
});

/**
 * The line no named spanner covers: whatever words the writer chose, carried over a passage.
 * The words travel in the same `<direction>` as the line, so a reader keeps them as one mark
 * rather than printing the text at the note and starting a blank line beside it.
 */
describe('bracket lines', () => {
  it('round-trips a hooked bracket with its words', () => {
    const score = scoreWith([
      middleC().withBracketLine({
        placement: 'start',
        text: 'sul pont.',
        lineType: 'dashed',
        lineEnd: 'down',
        placementSide: 'above',
      }),
      middleC().withBracketLine({ placement: 'stop' }),
    ]);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<bracket type="start" number="1" line-type="dashed" line-end="down"/>');
    expect(xml).toContain('sul pont.');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = reimported.parts[0].staves[0].measures[0].voices[0];
    const start = voice[0].notes[0].bracketLine;

    expect(start?.placement).toBe('start');
    expect(start?.text).toBe('sul pont.');
    expect(start?.lineType).toBe('dashed');
    expect(start?.lineEnd).toBe('down');
    expect(voice[1].notes[0].bracketLine?.placement).toBe('stop');
  });

  /** A line with no hooks is `<dashes>`, which is a different element, not an attribute. */
  it('writes a hookless line as dashes', () => {
    const score = scoreWith([
      middleC().withBracketLine({ placement: 'start', text: 'rit.', lineEnd: 'none' }),
      middleC().withBracketLine({ placement: 'stop', lineEnd: 'none' }),
    ]);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<dashes type="start"');
    expect(xml).not.toContain('<bracket type="start"');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const start = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0].bracketLine;
    expect(start?.lineEnd).toBe('none');
    expect(start?.text).toBe('rit.');
  });
});
