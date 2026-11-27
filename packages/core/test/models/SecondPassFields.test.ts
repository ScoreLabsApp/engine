import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../src/importers/MusicXMLParser';
import { Note } from '../../src/models/Note.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Duration } from '../../src/types/Duration.js';
import { HairpinType } from '../../src/types/Hairpin.js';

/**
 * The fields the second *Behind Bars* pass added, and two that were already there and never
 * saved: a feathered beam and a bracket line both came back from `fromJSON` and were never
 * written by `toJSON`, so a saved score lost them.
 */
describe('Note JSON round trip', () => {
  const base = () => new Note(Duration.Sixteenth, new Pitch(67));

  it('keeps a secondary beam break (`RUL-B1`)', () => {
    const note = base().withSecondaryBeamBreak(true);
    expect(Note.fromJSON(note.toJSON()).secondaryBeamBreak).toBe(true);
  });

  it('keeps a feathered beam and a bracket line', () => {
    const note = base()
      .withBeamFan('accel')
      .withBracketLine({ placement: 'start', text: 'motif', lineType: 'solid', lineEnd: 'down' });
    const back = Note.fromJSON(note.toJSON());
    expect(back.beamFan).toBe('accel');
    expect(back.bracketLine).toEqual(note.bracketLine);
  });

  it('keeps a niente hairpin (`RUL-H1`)', () => {
    const note = base().withHairpin({
      type: HairpinType.Crescendo,
      placement: 'start',
      niente: true,
    });
    expect(Note.fromJSON(note.toJSON()).hairpin?.niente).toBe(true);
  });
});

describe('MusicXML niente', () => {
  const parser = new MusicXMLParser(new DOMParser());

  const scoreWith = (startAttrs: string, stopAttrs: string, type: string) => `<?xml version="1.0"?>
    <score-partwise version="4.0">
      <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
      <part id="P1">
        <measure number="1">
          <attributes><divisions>1</divisions><key><fifths>0</fifths></key>
            <time><beats>4</beats><beat-type>4</beat-type></time>
            <clef><sign>G</sign><line>2</line></clef></attributes>
          <direction><direction-type><wedge type="${type}"${startAttrs}/></direction-type></direction>
          <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note>
          <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note>
          <direction><direction-type><wedge type="stop"${stopAttrs}/></direction-type></direction>
        </measure>
      </part>
    </score-partwise>`;

  const hairpins = (xml: string) =>
    parser.parse(xml).parts[0].staves[0].measures[0].voices[0].map((ns) => ns.notes[0].hairpin);

  it('reads a crescendo out of nothing from its start wedge', () => {
    const [start] = hairpins(scoreWith(' niente="yes"', '', 'crescendo'));
    expect(start?.niente).toBe(true);
  });

  it('reads a diminuendo to nothing from its stop wedge', () => {
    const [, stop] = hairpins(scoreWith('', ' niente="yes"', 'diminuendo'));
    expect(stop?.niente).toBe(true);
  });

  it('leaves an ordinary hairpin ordinary', () => {
    const [start, stop] = hairpins(scoreWith('', '', 'crescendo'));
    expect(start?.niente).toBeUndefined();
    expect(stop?.niente).toBeUndefined();
  });
});

/**
 * `cresc. - - -` arrives as words and `<dashes>` in one `<direction>`, and a dashes stop later.
 * The plain words are a hairpin in words; anything longer is a worded line, drawn dashed.
 */
describe('MusicXML worded dashes', () => {
  const parser = new MusicXMLParser(new DOMParser());

  const scoreWith = (words: string) => `<?xml version="1.0"?>
    <score-partwise version="4.0">
      <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
      <part id="P1">
        <measure number="1">
          <attributes><divisions>1</divisions><key><fifths>0</fifths></key>
            <time><beats>4</beats><beat-type>4</beat-type></time>
            <clef><sign>G</sign><line>2</line></clef></attributes>
          <direction placement="below">
            <direction-type><words>${words}</words></direction-type>
            <direction-type><dashes type="start" number="1"/></direction-type>
          </direction>
          <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note>
          <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note>
          <direction><direction-type><dashes type="stop" number="1"/></direction-type></direction>
        </measure>
      </part>
    </score-partwise>`;

  const notes = (xml: string) =>
    parser.parse(xml).parts[0].staves[0].measures[0].voices[0].map((ns) => ns.notes[0]);

  it('reads "cresc." with dashes as a crescendo in words, start and stop', () => {
    const [start, stop] = notes(scoreWith('cresc.'));
    expect(start.hairpin).toMatchObject({
      type: HairpinType.Crescendo,
      placement: 'start',
      style: 'text',
    });
    expect(stop.hairpin).toMatchObject({ placement: 'stop', style: 'text' });
    expect(start.bracketLine).toBeUndefined();
  });

  it('reads "dim." with dashes as a diminuendo in words', () => {
    const [start] = notes(scoreWith('dim.'));
    expect(start.hairpin).toMatchObject({ type: HairpinType.Decrescendo, style: 'text' });
  });

  it('keeps longer words as a dashed line, below where the file put it', () => {
    const [start] = notes(scoreWith('poco a poco cresc.'));
    expect(start.hairpin).toBeUndefined();
    expect(start.bracketLine).toMatchObject({
      text: 'poco a poco cresc.',
      lineType: 'dashed',
      lineEnd: 'none',
      placementSide: 'below',
    });
  });
});

/**
 * A part's instrument, when the file's MIDI program says one thing and its names another.
 * The Nutcracker's trumpets carry a double bass's and a harp's programs.
 */
describe('MusicXML instrument by name', () => {
  const parser = new MusicXMLParser(new DOMParser());

  const partWith = (
    partName: string,
    instrumentName: string,
    program: number,
  ) => `<?xml version="1.0"?>
    <score-partwise version="4.0">
      <part-list><score-part id="P1"><part-name>${partName}</part-name>
        <score-instrument id="P1-I1"><instrument-name>${instrumentName}</instrument-name></score-instrument>
        <midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>${program}</midi-program></midi-instrument>
      </score-part></part-list>
      <part id="P1"><measure number="1">
        <attributes><divisions>1</divisions><clef><sign>G</sign><line>2</line></clef></attributes>
        <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note>
      </measure></part>
    </score-partwise>`;

  const instrumentOf = (xml: string) => parser.parse(xml).parts[0].instrument;

  it('takes the name over a program of another family', () => {
    expect(instrumentOf(partWith('Trombe I in A', 'A Trumpet', 44))).toMatchObject({
      sound: 'trumpet',
      family: 'brass',
    });
  });

  it('reads orchestral percussion names as percussion', () => {
    expect(instrumentOf(partWith('Percussion(Piatti)', 'Piatti', 1))?.family).toBe('percussion');
  });

  it('reads the cor anglais as a woodwind, not a horn', () => {
    expect(instrumentOf(partWith('Cor Inglese', 'English Horn', 70))?.family).toBe('woodwind');
  });

  it('keeps the program where the name is ambiguous', () => {
    // A choir's alto, not a viola.
    expect(instrumentOf(partWith('Alto', 'Alto', 53))?.family).toBe('voice');
  });
});
