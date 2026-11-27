import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../src/importers/MusicXMLParser';
import { Accidental } from '../../src/types/Accidental.js';
import { NoteheadShape } from '../../src/types/NoteheadShape.js';

describe('MusicXMLParser', () => {
  const parser = new MusicXMLParser(new DOMParser());

  it('throws an error for invalid XML', () => {
    expect(() => parser.parse('not xml')).toThrow(/No '<' found in content/);
  });

  it('throws an error for unsupported root tag', () => {
    const invalidXml = `<?xml version="1.0" encoding="UTF-8"?>\n<invalid-root></invalid-root>`;
    expect(() => parser.parse(invalidXml)).toThrow(/Unsupported format: invalid-root/);
  });

  it('parses basic score metadata successfully', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
      <!DOCTYPE score-partwise PUBLIC
          "-//Recordare//DTD MusicXML 4.0 Partwise//EN"
          "http://www.musicxml.org/dtds/partwise.dtd">
      <score-partwise version="4.0">
        <movement-title>Test Score</movement-title>
        <identification>
          <creator type="composer">Test Composer</creator>
        </identification>
        <part-list>
          <score-part id="P1">
            <part-name>Piano</part-name>
          </score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key>
                <fifths>0</fifths>
              </key>
              <time>
                <beats>4</beats>
                <beat-type>4</beat-type>
              </time>
              <clef>
                <sign>G</sign>
                <line>2</line>
              </clef>
            </attributes>
            <direction>
              <direction-type>
                <dynamics>
                  <mf/>
                </dynamics>
              </direction-type>
            </direction>
            <note>
              <pitch>
                <step>C</step>
                <octave>4</octave>
              </pitch>
              <duration>1</duration>
              <type>quarter</type>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);

    const measure = score.parts[0].staves[0].measures[0];
    const noteSet = measure.voices![0][0];
    expect(noteSet.notes[0].dynamic).toBe('mf');
  });

  /**
   * FIV-D1: `<other-dynamics>` carries its words as text. Taking the element's name as the
   * dynamic printed "other-dynamics" where Chopin wrote *dolente*.
   */
  it('reads <other-dynamics> as words, and a mark it spells as the mark', () => {
    const direction = (inner: string, placement = 'below') =>
      `<direction placement="${placement}"><direction-type><dynamics>${inner}</dynamics></direction-type></direction>`;
    const note = (step: string) =>
      `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
        <part id="P1"><measure number="1">
          <attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time>
            <clef><sign>G</sign><line>2</line></clef></attributes>
          ${direction('<other-dynamics>dolente</other-dynamics>')}
          ${note('C')}
          ${note('D')}
          ${note('E')}
        </measure>
        <measure number="2">
          ${direction('<other-dynamics>(</other-dynamics><p/><other-dynamics>)</other-dynamics>')}
          ${note('F')}
          ${note('G')}
          ${note('A')}
        </measure></part>
      </score-partwise>`;

    const [m1, m2] = parser.parse(xml).parts[0].staves[0].measures;
    const first = m1.voices[0][0].notes[0];

    expect(first.dynamic).toBeUndefined();
    expect(first.staffText).toBe('dolente');
    expect(first.staffTextPlacement).toBe('below');
    expect(m2.voices[0][0].notes[0].dynamic).toBe('p');
    expect(m2.voices[0][0].notes[0].staffText).toBeUndefined();
  });

  /**
   * FIV-D3: a `<direction>` sits at the current position — where the next note begins. Hanging
   * its dynamic on the note before moved every mid-bar dynamic one note early.
   */
  it('puts a mid-bar dynamic on the note after it, per staff', () => {
    const dyn = (mark: string, staff: number) =>
      `<direction><direction-type><dynamics><${mark}/></dynamics></direction-type><staff>${staff}</staff></direction>`;
    const note = (step: string, staff: number, rest = false) =>
      `<note>${rest ? '<rest/>' : `<pitch><step>${step}</step><octave>4</octave></pitch>`}<duration>1</duration><voice>${staff}</voice><type>quarter</type><staff>${staff}</staff></note>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
        <part id="P1"><measure number="1">
          <attributes><divisions>1</divisions><staves>2</staves>
            <time><beats>3</beats><beat-type>4</beat-type></time>
            <clef number="1"><sign>G</sign><line>2</line></clef>
            <clef number="2"><sign>F</sign><line>4</line></clef></attributes>
          ${note('C', 1)}
          ${dyn('sfp', 1)}
          ${note('D', 1, true)}
          ${note('E', 1)}
          <backup><duration>3</duration></backup>
          ${note('C', 2)}
          ${note('D', 2)}
          ${dyn('p', 2)}
          ${note('E', 2)}
        </measure></part>
      </score-partwise>`;

    const [upper, lower] = parser.parse(xml).parts[0].staves;
    const marks = (m: (typeof upper.measures)[number]) =>
      m.voices[0].map((ns) => ns.notes[0].dynamic ?? null);

    expect(marks(upper.measures[0])).toEqual([null, 'sfp', null]);
    expect(marks(lower.measures[0])).toEqual([null, null, 'p']);
  });

  /** FIV-N1: the short name every later system prints comes from the file. */
  it('reads <part-abbreviation>, and honours print-object="no"', () => {
    const part = (id: string, abbr: string) =>
      `<score-part id="${id}"><part-name>Clarinetto in Si♭</part-name>${abbr}</score-part>`;
    const body = (id: string) =>
      `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions></attributes>
        <note><rest measure="yes"/><duration>4</duration><type>whole</type></note></measure></part>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0"><part-list>
        ${part('P1', '<part-abbreviation>Cl.\n  Si♭</part-abbreviation>')}
        ${part('P2', '<part-abbreviation print-object="no">Cl.</part-abbreviation>')}
      </part-list>${body('P1')}${body('P2')}</score-partwise>`;

    const [first, second] = parser.parse(xml).parts;

    expect(first.abbreviation).toBe('Cl. Si♭');
    expect(second.abbreviation).toBeUndefined();
  });

  /** FIV-B1: a file declaring no groups gets its families bracketed; the singers' barlines stay apart. */
  it('brackets consecutive parts of one family when the file declares no groups', () => {
    const fam = (id: string, family: string) => ({ id, instrument: { family } });
    const groups = MusicXMLParser.inferFamilyGroups([
      fam('cl1', 'woodwind'),
      fam('cl2', 'woodwind'),
      fam('v1', 'voice'),
      fam('v2', 'voice'),
      fam('pno', 'keyboard'),
      fam('va', 'string'),
      fam('vc', 'string'),
    ]);

    expect(groups.map((g) => [g.partIds, g.barlinesThrough])).toEqual([
      [['cl1', 'cl2'], true],
      [['v1', 'v2'], false],
      [['va', 'vc'], true],
    ]);
    expect(MusicXMLParser.inferFamilyGroups([fam('a', 'string'), fam('b', 'string')])).toEqual([]);
  });

  /** EYE-B1: a keyboard written as two single-staff parts is one instrument, and braced. */
  it('braces two adjacent single-staff keyboard parts, and nothing else', () => {
    const kbd = (id: string, staves = 1) => ({
      id,
      instrument: { family: 'keyboard' },
      staves: Array(staves).fill({}),
    });

    const [brace] = MusicXMLParser.inferFamilyGroups([kbd('rh'), kbd('lh')]);
    expect(brace).toMatchObject({ symbol: 'brace', partIds: ['rh', 'lh'], barlinesThrough: true });

    // A two-staff piano is already one part, and two of them are two instruments.
    expect(MusicXMLParser.inferFamilyGroups([kbd('p1', 2), kbd('p2', 2)])).toEqual([]);
  });

  /** FIV-N2: no abbreviation in the file — the instrument's own, when the name is that instrument. */
  it('falls back to the instrument short name only where the part is named for it', () => {
    const violin = { name: 'Violin', key: 'violin', shortName: 'Vln.' };
    const piano = { name: 'Acoustic Grand Piano', key: 'piano', shortName: 'Pno.' };

    expect(MusicXMLParser.instrumentShortName('Violino I', violin)).toBe('Vln. I');
    expect(MusicXMLParser.instrumentShortName('Piano', piano)).toBe('Pno.');
    expect(MusicXMLParser.instrumentShortName('Rigoletto', piano)).toBeUndefined();
  });

  it('parses full tie/slur lifecycle metadata with numbering', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>C</step><octave>4</octave></pitch>
              <duration>2</duration>
              <type>half</type>
              <tie type="start"/>
              <notations>
                <tied type="start" number="2"/>
                <slur type="start" number="2" orientation="over"/>
              </notations>
            </note>
          </measure>
          <measure number="2">
            <note>
              <pitch><step>C</step><octave>4</octave></pitch>
              <duration>2</duration>
              <type>half</type>
              <tie type="stop"/>
              <notations>
                <tied type="stop" number="2"/>
                <slur type="stop" number="2" orientation="over"/>
              </notations>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml, { useOriginalSlurDirections: true });
    const first = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];
    const second = score.parts[0].staves[0].measures[1].voices![0][0].notes[0];

    expect(first.tie).toBe(true);
    expect(first.tieSpans).toEqual([
      { placement: 'start', number: 1 },
      { placement: 'start', number: 2 },
    ]);
    expect(first.slurs).toEqual([{ placement: 'start', direction: 'up', number: 2 }]);

    expect(second.tie).toBeUndefined();
    expect(second.tieSpans).toEqual([
      { placement: 'stop', number: 1 },
      { placement: 'stop', number: 2 },
    ]);
    expect(second.slurs).toEqual([{ placement: 'stop', direction: 'up', number: 2 }]);
  });

  it('parses tuplet engraving semantics (placement, bracket, number formatting)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>C</step><octave>4</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
              <time-modification>
                <actual-notes>3</actual-notes>
                <normal-notes>2</normal-notes>
              </time-modification>
              <notations>
                <tuplet type="start" number="2" bracket="yes" placement="below" show-number="both">
                  <tuplet-actual><tuplet-number>5</tuplet-number></tuplet-actual>
                  <tuplet-normal><tuplet-number>4</tuplet-number></tuplet-normal>
                </tuplet>
              </notations>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const note = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];

    expect(note.tuplet).toEqual({
      actual: 3,
      normal: 2,
      type: 'start',
      number: 2,
      placement: 'below',
      bracket: 'yes',
      showNumber: 'both',
      actualDisplay: 5,
      normalDisplay: 4,
    });
  });

  it('parses all MusicXML beam levels (secondary/tertiary hooks included)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>4</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>C</step><octave>5</octave></pitch>
              <duration>1</duration>
              <type>16th</type>
              <beam number="1">begin</beam>
              <beam number="2">forward hook</beam>
            </note>
            <note>
              <pitch><step>D</step><octave>5</octave></pitch>
              <duration>1</duration>
              <type>16th</type>
              <beam number="1">end</beam>
              <beam number="2">backward hook</beam>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const first = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];
    const second = score.parts[0].staves[0].measures[0].voices![0][1].notes[0];

    expect(first.beamGroup).toBeDefined();
    expect(second.beamGroup).toBe(first.beamGroup);

    expect(first.beamLevels).toEqual({
      1: 'begin',
      2: 'forward hook',
    });
    expect(second.beamLevels).toEqual({
      1: 'end',
      2: 'backward hook',
    });
  });

  it('parses grace note metadata (slash, steal-time, make-time, cue-size)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>4</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <grace slash="yes" steal-time-following="35" make-time="15"/>
              <pitch><step>D</step><octave>5</octave></pitch>
              <type size="cue">eighth</type>
            </note>
            <note>
              <pitch><step>E</step><octave>5</octave></pitch>
              <duration>4</duration>
              <type>quarter</type>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const graceNote = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];

    expect(graceNote.isGrace).toBe(true);
    expect(graceNote.isCue).toBe(true);
    expect(graceNote.grace).toEqual({
      slash: true,
      stealTimeFollowing: 35,
      makeTime: 15,
      cueSize: true,
    });
  });

  it('parses cue notes from both <cue/> and <type size="cue">', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <cue/>
              <pitch><step>C</step><octave>5</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
            </note>
            <note>
              <pitch><step>D</step><octave>5</octave></pitch>
              <duration>1</duration>
              <type size="cue">quarter</type>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const first = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];
    const second = score.parts[0].staves[0].measures[0].voices![0][1].notes[0];

    expect(first.isCue).toBe(true);
    expect(second.isCue).toBe(true);
  });

  it('parses a single-stem tremolo as an ornament and a two-note tremolo as a span', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>2</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>C</step><octave>5</octave></pitch>
              <duration>2</duration>
              <type>quarter</type>
              <notations><ornaments><tremolo type="single">2</tremolo></ornaments></notations>
            </note>
            <note>
              <pitch><step>D</step><octave>5</octave></pitch>
              <duration>2</duration>
              <type>quarter</type>
              <notations><ornaments><tremolo type="start">3</tremolo></ornaments></notations>
            </note>
            <note>
              <pitch><step>E</step><octave>5</octave></pitch>
              <duration>2</duration>
              <type>quarter</type>
              <notations><ornaments><tremolo type="stop">3</tremolo></ornaments></notations>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const voice = score.parts[0].staves[0].measures[0].voices![0];

    // `type="single"` puts the strokes through one stem: an ornament on that note.
    expect(voice[0].notes[0].ornament).toBe('tremolo-2');
    expect(voice[0].notes[0].tremoloSpan).toBeUndefined();

    // `type="start"`/`"stop"` draws the beams *between* two stems, which no single-note
    // ornament can express — it is a span carried by the pair.
    expect(voice[1].notes[0].tremoloSpan).toEqual({ beams: 3, placement: 'start' });
    expect(voice[2].notes[0].tremoloSpan).toEqual({ beams: 3, placement: 'stop' });
    expect(voice[1].notes[0].ornament).toBeUndefined();
    expect(voice[2].notes[0].ornament).toBeUndefined();
  });

  it('parses delayed turn ornament details, accidental marks, and wavy-line extenders', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>C</step><octave>5</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
              <notations>
                <ornaments>
                  <trill-mark/>
                  <accidental-mark placement="above">sharp</accidental-mark>
                  <wavy-line type="start" number="1"/>
                </ornaments>
              </notations>
            </note>
            <note>
              <pitch><step>D</step><octave>5</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
              <notations>
                <ornaments>
                  <delayed-turn/>
                  <wavy-line type="stop" number="1"/>
                </ornaments>
              </notations>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const voice = score.parts[0].staves[0].measures[0].voices![0];
    const first = voice[0].notes[0];
    const second = voice[1].notes[0];

    expect(first.ornament).toBe('trill');
    expect(first.ornamentDetails?.wavyLine).toEqual({ type: 'start', number: 1 });
    expect(first.ornamentDetails?.accidentalMarks).toEqual([
      { accidental: 'sharp', placement: 'above' },
    ]);
    expect(second.ornament).toBe('delayed-turn');
    expect(second.ornamentDetails?.wavyLine).toEqual({ type: 'stop', number: 1 });
  });

  it('parses roadmap directions (segno/coda/DC/DS/Fine/To Coda)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <direction>
              <direction-type><segno/></direction-type>
              <direction-type><coda/></direction-type>
              <direction-type><words>D.S. al Coda</words></direction-type>
              <direction-type><words>Fine</words></direction-type>
              <sound dacapo="yes" tocoda="yes"/>
            </direction>
            <note>
              <pitch><step>C</step><octave>4</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const measure = score.parts[0].staves[0].measures[0];

    expect(measure.roadmapDirections).toEqual(
      expect.arrayContaining(['𝄋 Segno', '𝄌 Coda', 'D.S.', 'Fine', 'D.C.', 'To Coda']),
    );
    expect(measure.roadmapDirections?.length).toBe(6);
  });

  it('parses cautionary/parenthesized accidental metadata', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>F</step><octave>4</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
              <accidental cautionary="yes" parentheses="yes">natural</accidental>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const note = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];

    expect(note.accidental).toBe('natural');
    expect(note.accidentalDisplay).toEqual({
      cautionary: true,
      parenthesized: true,
    });
  });

  it('parses triple-sharp and triple-flat accidentals and alters', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>F</step><alter>3</alter><octave>4</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
              <accidental>triple-sharp</accidental>
            </note>
            <note>
              <pitch><step>B</step><alter>-3</alter><octave>4</octave></pitch>
              <duration>1</duration>
              <type>quarter</type>
              <accidental>triple-flat</accidental>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const notes = score.parts[0].staves[0].measures[0].voices![0].flatMap((ns) => ns.notes);

    expect(notes[0].pitch?.alter).toBe(3);
    expect(notes[0].accidental).toBe(Accidental.TripleSharp);

    expect(notes[1].pitch?.alter).toBe(-3);
    expect(notes[1].accidental).toBe(Accidental.TripleFlat);
  });

  it('does not force a new accidental on tied continuation across barline', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note>
              <pitch><step>G</step><alter>1</alter><octave>4</octave></pitch>
              <duration>4</duration>
              <type>whole</type>
              <tie type="start"/>
            </note>
          </measure>
          <measure number="2">
            <note>
              <pitch><step>G</step><alter>1</alter><octave>4</octave></pitch>
              <duration>4</duration>
              <type>whole</type>
              <tie type="stop"/>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const second = score.parts[0].staves[0].measures[1].voices![0][0].notes[0];
    expect(second.accidental).toBeUndefined();
  });

  it('parses rest display-position metadata from MusicXML', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note default-y="15">
              <rest>
                <display-step>B</display-step>
                <display-octave>4</display-octave>
              </rest>
              <duration>1</duration>
              <type>quarter</type>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml, { useOriginalTextPositions: true });
    const rest = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];
    expect(rest.isRest).toBe(true);
    expect(rest.restDisplay).toEqual({
      displayStep: 6,
      displayOctave: 4,
      defaultY: 15,
    });
  });

  it('keeps beam groups across staff changes for cross-staff beaming', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <staves>2</staves>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef number="1"><sign>G</sign><line>2</line></clef>
              <clef number="2"><sign>F</sign><line>4</line></clef>
            </attributes>
            <note>
              <pitch><step>E</step><octave>5</octave></pitch>
              <duration>1</duration>
              <voice>1</voice>
              <type>eighth</type>
              <staff>1</staff>
              <beam number="1">begin</beam>
            </note>
            <note>
              <pitch><step>B</step><octave>3</octave></pitch>
              <duration>1</duration>
              <voice>1</voice>
              <type>eighth</type>
              <staff>2</staff>
              <beam number="1">end</beam>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const upper = score.parts[0].staves[0].measures[0].voices![0].find((ns) => !ns.notes[0].isRest)!
      .notes[0];
    const lower = score.parts[0].staves[1].measures[0].voices![0].find((ns) => !ns.notes[0].isRest)!
      .notes[0];
    expect(upper.beamGroup).toBeDefined();
    expect(lower.beamGroup).toBe(upper.beamGroup);
  });

  it('parses multi-measure rest count from measure-style', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef>
              <measure-style><multiple-rest>8</multiple-rest></measure-style>
            </attributes>
            <note>
              <rest/>
              <duration>4</duration>
              <type>whole</type>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    const score = parser.parse(xml);
    const measure = score.parts[0].staves[0].measures[0];
    expect(measure.multiMeasureRestCount).toBe(8);
  });

  it('blocks custom external entity declarations (XXE prevention)', () => {
    const xxeXml = `<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE score-partwise [
        <!ENTITY xxe SYSTEM "file:///etc/passwd">
      ]>
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>&xxe;</part-name></score-part>
        </part-list>
      </score-partwise>`;

    expect(() => parser.parse(xxeXml)).toThrow(
      /Security Error: External entity declarations are forbidden/,
    );
  });

  it('blocks custom system DTD resolutions (SSRF prevention)', () => {
    const ssrfXml = `<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE score-partwise SYSTEM "http://169.254.169.254/latest/meta-data/">
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
      </score-partwise>`;

    expect(() => parser.parse(ssrfXml)).toThrow(
      /Security Error: Custom DTD system resolutions are forbidden/,
    );
  });

  it('allows standard MusicXML DTD resolutions', () => {
    const validXml = `<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
      <score-partwise version="4.0">
        <part-list>
          <score-part id="P1"><part-name>Piano</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <note><rest/><duration>4</duration></note>
          </measure>
        </part>
      </score-partwise>`;

    expect(() => parser.parse(validXml)).not.toThrow();
  });

  describe('MusicXMLImportOptions', () => {
    const optionsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="3.1">
        <part-list>
          <score-part id="P1"><part-name>Violin</part-name></score-part>
        </part-list>
        <part id="P1">
          <measure number="1">
            <attributes>
              <divisions>1</divisions>
              <clef><sign>G</sign><line>2</line></clef>
            </attributes>
            <note default-x="20.00" default-y="-30.00">
              <pitch><step>G</step><octave>4</octave></pitch>
              <duration>1</duration>
              <stem>down</stem>
              <notations>
                <slur type="start" orientation="over" placement="above"/>
              </notations>
            </note>
          </measure>
          <measure number="2">
            <print new-system="yes">
              <system-layout>
                <system-distance>150.00</system-distance>
                <top-system-distance>170.00</top-system-distance>
              </system-layout>
            </print>
            <note default-x="15.00" default-y="0.00">
              <pitch><step>F</step><octave>5</octave></pitch>
              <duration>1</duration>
              <stem>up</stem>
              <notations>
                <slur type="stop"/>
              </notations>
            </note>
          </measure>
        </part>
      </score-partwise>`;

    it('ignores original layout, stems, slurs, and text positions by default', () => {
      const parsed = parser.parse(optionsXml);
      const m1 = parsed.parts[0].staves[0].measures[0];
      const m2 = parsed.parts[0].staves[0].measures[1];

      // Measure 1 notes
      const note1 = m1.voices[0][0].notes[0];
      expect(note1.stemDirection).toBeUndefined();
      expect(note1.slur?.direction).toBeUndefined();
      expect(note1.placement).toBeUndefined();

      // System breaks & distances should NOT be set
      expect(m1.systemBreak).toBeUndefined();
      expect(m2.systemDistance).toBeUndefined();
      expect(m2.topSystemDistance).toBeUndefined();
    });

    it('enforces original layout, stems, slurs, and text positions when options are true', () => {
      const parsed = parser.parse(optionsXml, {
        useOriginalSystemBreaksAndLayouts: true,
        useOriginalStemDirections: true,
        useOriginalSlurDirections: true,
        useOriginalTextPositions: true,
      });
      const m1 = parsed.parts[0].staves[0].measures[0];
      const m2 = parsed.parts[0].staves[0].measures[1];

      // Measure 1 note
      const note1 = m1.voices[0][0].notes[0];
      expect(note1.stemDirection).toBe('down');
      expect(note1.slur?.direction).toBe('up');
      expect(note1.placement?.defaultX).toBe(20);
      expect(note1.placement?.defaultY).toBe(-30);

      // Measure 2 note
      const note2 = m2.voices[0][0].notes[0];
      expect(note2.stemDirection).toBe('up');

      // System breaks & distances
      expect(m1.systemBreak).toBe(true);
      expect(m2.systemDistance).toBe(150);
      expect(m2.topSystemDistance).toBe(170);
    });
  });

  describe('Multi-voice parsing', () => {
    it('correctly keeps notes in their respective voices on the same staff without bleeding', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list>
            <score-part id="P1"><part-name>Piano</part-name></score-part>
          </part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <!-- Voice 1: C4 whole note -->
              <note>
                <pitch><step>C</step><octave>4</octave></pitch>
                <duration>4</duration>
                <voice>1</voice>
                <type>whole</type>
              </note>
              <!-- Backup 4 divisions -->
              <backup><duration>4</duration></backup>
              <!-- Voice 2: E4 whole note -->
              <note>
                <pitch><step>E</step><octave>4</octave></pitch>
                <duration>4</duration>
                <voice>2</voice>
                <type>whole</type>
              </note>
            </measure>
          </part>
        </score-partwise>`;

      const parsed = parser.parse(xml);
      const m1 = parsed.parts[0].staves[0].measures[0];
      expect(m1.voices!.length).toBe(2);
      expect(m1.voices![0].length).toBe(1);
      expect(m1.voices![0][0].notes[0].pitch?.midiNumber).toBe(60);
      expect(m1.voices![1].length).toBe(1);
      expect(m1.voices![1][0].notes[0].pitch?.midiNumber).toBe(64);
    });

    it("hangs a pedal release on its own staff's notes, not the next staff's", () => {
      // The Polonaise releases after the right hand's last note and before the left hand's:
      // taken by the left hand's first note, it was drawn over the depression as a second Ped.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>2</beats><beat-type>4</beat-type></time>
                <staves>2</staves>
                <clef number="1"><sign>G</sign><line>2</line></clef>
                <clef number="2"><sign>F</sign><line>4</line></clef>
              </attributes>
              <direction><direction-type><pedal type="start"/></direction-type><staff>1</staff></direction>
              <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
              <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
              <direction><direction-type><pedal type="stop"/></direction-type><staff>1</staff></direction>
              <backup><duration>2</duration></backup>
              <note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><voice>5</voice><type>half</type><staff>2</staff></note>
            </measure>
          </part>
        </score-partwise>`;

      const staves = parser.parse(xml).parts[0].staves;
      const right = staves[0].measures[0].voices![0];
      const left = staves[1].measures[0].voices![0];
      // Down on the first note, up at the bar's end — one mark on the right hand, which is how
      // a depression released at the barline is kept — and nothing put on the left hand.
      expect(right[0].notes[0].pedal?.placement).toBe('start');
      expect(right[0].notes[0].pedal?.atMeasureEnd).toBe(true);
      expect(left[0].notes[0].pedal).toBeUndefined();
    });

    it("closes a line on its own staff's notes, not the next staff's", () => {
      // Schubert's theme: a line over the right hand's last crotchet stopped after it, before the
      // <backup>; taken by the left hand's first note, it ran on to the end of the piece.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>2</beats><beat-type>4</beat-type></time>
                <staves>2</staves>
                <clef number="1"><sign>G</sign><line>2</line></clef>
                <clef number="2"><sign>F</sign><line>4</line></clef>
              </attributes>
              <direction placement="above"><direction-type><bracket type="start" number="1" line-end="none"/></direction-type><staff>1</staff></direction>
              <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
              <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
              <direction placement="above"><direction-type><bracket type="stop" number="1" line-end="none"/></direction-type><staff>1</staff></direction>
              <backup><duration>2</duration></backup>
              <note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><voice>5</voice><type>half</type><staff>2</staff></note>
            </measure>
          </part>
        </score-partwise>`;

      const staves = parser.parse(xml).parts[0].staves;
      const right = staves[0].measures[0].voices![0];
      const left = staves[1].measures[0].voices![0];
      expect(right[0].notes[0].bracketLine?.placement).toBe('start');
      expect(right[1].notes[0].bracketLine?.placement).toBe('stop');
      expect(left[0].notes[0].bracketLine).toBeUndefined();
    });

    it('keeps a line started and stopped round one note on that note', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>1</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <direction><direction-type><bracket type="start" number="1" line-end="none"/></direction-type></direction>
              <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
              <direction><direction-type><bracket type="stop" number="1" line-end="none"/></direction-type></direction>
            </measure>
          </part>
        </score-partwise>`;

      const note = parser.parse(xml).parts[0].staves[0].measures[0].voices![0][0].notes[0];
      expect(note.bracketLine?.placement).toBe('start');
      expect(note.bracketLine?.closesOnItsNote).toBe(true);
    });

    it('reads a silent bar of 12/8 as one rest', () => {
      // Vivaldi's Siciliana: six crotchets with no <type> became a semibreve and a minim.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>4</divisions>
                <time><beats>12</beats><beat-type>8</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <note><rest measure="yes"/><duration>24</duration><voice>1</voice></note>
            </measure>
          </part>
        </score-partwise>`;

      const voice = parser.parse(xml).parts[0].staves[0].measures[0].voices![0];
      expect(voice).toHaveLength(1);
      expect(voice[0].notes[0].isRest).toBe(true);
      expect(voice[0].notes[0].dotCount).toBe(1);
    });

    it('closes an 8va with an 8va stop, not an 8vb', () => {
      // The carol's 8va, broken at a system's end, carried on under the staff as an 8vb.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>2</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <direction><direction-type><octave-shift type="down" size="8"/></direction-type></direction>
              <note><pitch><step>C</step><octave>6</octave></pitch><duration>1</duration><type>quarter</type></note>
              <direction><direction-type><octave-shift type="stop" size="8"/></direction-type></direction>
              <note><pitch><step>D</step><octave>6</octave></pitch><duration>1</duration><type>quarter</type></note>
            </measure>
          </part>
        </score-partwise>`;

      // The stop is written after C6, so the 8va covers C6 alone: it starts and stops there.
      const voice = parser.parse(xml).parts[0].staves[0].measures[0].voices![0];
      expect(voice[0].notes[0].ottava?.type).toBe('8va');
      expect(voice[0].notes[0].ottava?.placement).toBe('startStop');
      expect(voice[1].notes[0].ottava).toBeUndefined();
    });

    it("ends an ottava on its own voice's last note, not the other hand's next one (EYE-O4)", () => {
      // The Nocturne in F minor writes the 8va's stop after the right hand's notes; the next
      // note in the file, after the <backup>, is the left hand's.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>2</beats><beat-type>4</beat-type></time>
                <staves>2</staves>
                <clef number="1"><sign>G</sign><line>2</line></clef>
                <clef number="2"><sign>F</sign><line>4</line></clef>
              </attributes>
              <direction><direction-type><octave-shift type="down" size="8"/></direction-type><staff>1</staff></direction>
              <note><pitch><step>C</step><octave>6</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
              <note><pitch><step>D</step><octave>6</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
              <direction><direction-type><octave-shift type="stop" size="8"/></direction-type><staff>1</staff></direction>
              <backup><duration>2</duration></backup>
              <note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><voice>5</voice><type>half</type><staff>2</staff></note>
            </measure>
          </part>
        </score-partwise>`;

      const staves = parser.parse(xml).parts[0].staves;
      const right = staves[0].measures[0].voices![0];
      const left = staves[1].measures[0].voices![0];
      expect(right[0].notes[0].ottava?.placement).toBe('start');
      expect(right[1].notes[0].ottava?.placement).toBe('stop');
      expect(left[0].notes[0].ottava).toBeUndefined();
    });

    it('reads the side a fingering is written on', () => {
      // Lemoine's left-hand chords are fingered under the staff.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <clef><sign>F</sign><line>4</line></clef>
              </attributes>
              <note>
                <pitch><step>G</step><octave>3</octave></pitch>
                <duration>4</duration>
                <type>whole</type>
                <notations><technical><fingering placement="below">5</fingering></technical></notations>
              </note>
            </measure>
          </part>
        </score-partwise>`;

      const note = parser.parse(xml).parts[0].staves[0].measures[0].voices![0][0].notes[0];
      expect(note.fingering).toBe(5);
      expect(note.fingeringPlacement).toBe('below');
    });

    it('handles forward elements by inserting rests in the respective voice', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list>
            <score-part id="P1"><part-name>Piano</part-name></score-part>
          </part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <!-- Voice 1: C4 whole note -->
              <note>
                <pitch><step>C</step><octave>4</octave></pitch>
                <duration>4</duration>
                <voice>1</voice>
                <type>whole</type>
              </note>
              <backup><duration>4</duration></backup>
              <!-- Voice 2: forward 2 beats, then half note G4 -->
              <forward>
                <duration>2</duration>
                <voice>2</voice>
              </forward>
              <note>
                <pitch><step>G</step><octave>4</octave></pitch>
                <duration>2</duration>
                <voice>2</voice>
                <type>half</type>
              </note>
            </measure>
          </part>
        </score-partwise>`;

      const parsed = parser.parse(xml);
      const m1 = parsed.parts[0].staves[0].measures[0];
      expect(m1.voices!.length).toBe(2);
      // Voice 1: C4 whole note
      expect(m1.voices![0][0].notes[0].pitch?.midiNumber).toBe(60);
      // Voice 2: half rest followed by G4 half note
      expect(m1.voices![1][0].notes[0].isRest).toBe(true);
      expect(m1.voices![1][1].notes[0].pitch?.midiNumber).toBe(67);
      // A forward prints nothing: the second voice's gap is kept as time, not shown as a rest.
      expect(m1.voices![1][0].notes[0].noteheadDisplay?.hidden).toBe(true);
    });

    it("prints the rests in a gap in a staff's first voice", () => {
      // The first voice's gaps are the staff's own silence (Corelli Op. 4 No. 2 writes a
      // second voice's gap with <forward> and expects nothing printed there, but the first
      // voice carries the staff and its silence is shown).
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list>
            <score-part id="P1"><part-name>Flute</part-name></score-part>
          </part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <forward><duration>2</duration></forward>
              <note>
                <pitch><step>G</step><octave>4</octave></pitch>
                <duration>2</duration>
                <voice>1</voice>
                <type>half</type>
              </note>
            </measure>
          </part>
        </score-partwise>`;

      const m1 = parser.parse(xml).parts[0].staves[0].measures[0];
      expect(m1.voices![0][0].notes[0].isRest).toBe(true);
      expect(m1.voices![0][0].notes[0].noteheadDisplay?.hidden).toBeFalsy();
    });

    it('correctly handles hairpins enclosing chords without splitting across chord notes', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list>
            <score-part id="P1"><part-name>Piano</part-name></score-part>
          </part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <direction placement="below">
                <direction-type>
                  <wedge type="diminuendo" number="1"/>
                </direction-type>
                <staff>1</staff>
              </direction>
              <!-- Primary note of chord -->
              <note>
                <pitch><step>D</step><octave>4</octave></pitch>
                <duration>2</duration>
                <voice>1</voice>
                <type>half</type>
                <staff>1</staff>
              </note>
              <!-- Secondary note of chord -->
              <note>
                <chord/>
                <pitch><step>F</step><octave>4</octave></pitch>
                <duration>2</duration>
                <voice>1</voice>
                <type>half</type>
                <staff>1</staff>
              </note>
              <direction placement="below">
                <direction-type>
                  <wedge type="stop" number="1"/>
                </direction-type>
                <staff>1</staff>
              </direction>
              <!-- Subsequent note in same measure -->
              <note>
                <pitch><step>C</step><octave>4</octave></pitch>
                <duration>2</duration>
                <voice>1</voice>
                <type>half</type>
                <staff>1</staff>
              </note>
            </measure>
          </part>
        </score-partwise>`;

      const parsed = parser.parse(xml);
      const m1 = parsed.parts[0].staves[0].measures[0];
      const chordNoteSet = m1.voices![0][0];
      expect(chordNoteSet.notes.length).toBe(2);
      // Primary note should have upgraded to startStop
      expect(chordNoteSet.notes[0].hairpin).toEqual({
        type: 'decrescendo',
        placement: 'startStop',
      });
      // Secondary note should NOT have a separate stop hairpin
      expect(chordNoteSet.notes[1].hairpin).toBeUndefined();

      // Subsequent note should have no hairpin attached
      const nextNoteSet = m1.voices![0][1];
      expect(nextNoteSet.notes[0].hairpin).toBeUndefined();
    });

    /**
     * The Moonlight's bars 41–42: the right hand's voice written on the lower staff, the wedges
     * between its notes still naming the upper one. The upper staff has only the bar's opening
     * rest; the wedge belongs to the notes it stands between in the file.
     */
    it('puts a wedge on the note it stands next to when that note has crossed staves', () => {
      const note = (step: string, staff: number, voice = 1) => `
              <note>
                <pitch><step>${step}</step><octave>3</octave></pitch>
                <duration>1</duration><voice>${voice}</voice><type>quarter</type>
                <staff>${staff}</staff>
              </note>`;
      const wedge = (type: string) => `
              <direction placement="below">
                <direction-type><wedge type="${type}" number="1"/></direction-type>
                <staff>1</staff>
              </direction>`;
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <staves>2</staves>
                <clef number="1"><sign>G</sign><line>2</line></clef>
                <clef number="2"><sign>F</sign><line>4</line></clef>
              </attributes>
              <note><rest/><duration>1</duration><voice>1</voice><staff>1</staff></note>
              ${note('C', 2)}
              ${wedge('crescendo')}
              ${note('E', 2)}
              ${note('G', 2)}
              ${wedge('stop')}
            </measure>
          </part>
        </score-partwise>`;

      const parsed = parser.parse(xml);
      const upper = parsed.parts[0].staves[0].measures[0].voices!.flat();
      const lower = parsed.parts[0].staves[1].measures[0]
        .voices!.flat()
        .filter((ns) => !ns.notes[0].isRest);

      expect(upper.every((ns) => ns.notes[0].hairpin === undefined)).toBe(true);
      expect(lower.map((ns) => ns.notes[0].hairpin?.placement)).toEqual([
        undefined,
        'start',
        'stop',
      ]);
    });
  });

  /**
   * A one-bar repeat ending writes both halves of the bracket on the same measure: `start` on
   * its left barline and `stop` on its right. The two used to overwrite each other, and the
   * ending lost its number along with its opening hook.
   */
  describe('repeat endings', () => {
    const withEndings = (endings: string) => `<?xml version="1.0" encoding="UTF-8"?>
      <score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
        <part id="P1">
          <measure number="1">
            <attributes><divisions>1</divisions><key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef></attributes>
            <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
          </measure>
          <measure number="2">
            ${endings}
            <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
          </measure>
        </part>
      </score-partwise>`;

    it('keeps both halves of a one-bar ending on the bar that carries them', () => {
      const score = parser.parse(
        withEndings(`
          <barline location="left"><ending number="1" type="start"/></barline>
          <barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>`),
      );

      expect(score.parts[0].staves[0].measures[1].volta).toEqual({
        type: 'both',
        numbers: [1],
        placement: undefined,
      });
    });

    it('still reads a stop that closes an ending begun in an earlier bar', () => {
      const score = parser.parse(
        withEndings(`<barline location="right"><ending number="1" type="stop"/></barline>`),
      );

      expect(score.parts[0].staves[0].measures[1].volta).toMatchObject({
        type: 'stop',
        numbers: [1],
      });
    });

    it('reads a discontinued ending as an open bracket', () => {
      const score = parser.parse(
        withEndings(`<barline location="right"><ending number="2" type="discontinue"/></barline>`),
      );

      expect(score.parts[0].staves[0].measures[1].volta).toMatchObject({
        type: 'both',
        numbers: [2],
      });
    });
  });

  /**
   * The one mark MusicXML attaches to a barline rather than to a note: a fermata that holds the
   * silence at the end of a section. It was dropped entirely on import.
   */
  describe('barline fermatas', () => {
    const twoBars = (first: string, second: string) => `<?xml version="1.0"?>
      <score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>F</part-name></score-part></part-list>
        <part id="P1">
          <measure number="1">
            <attributes><divisions>1</divisions><key><fifths>0</fifths></key>
              <time><beats>4</beats><beat-type>4</beat-type></time>
              <clef><sign>G</sign><line>2</line></clef></attributes>
            <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
            ${first}
          </measure>
          <measure number="2">
            ${second}
            <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
          </measure>
        </part>
      </score-partwise>`;

    const measures = (xml: string) => parser.parse(xml).parts[0].staves[0].measures;

    it('reads one on a closing barline', () => {
      const m = measures(
        twoBars('<barline location="right"><fermata type="upright"/></barline>', ''),
      );

      expect(m[0].barlineFermata).toEqual({});
      expect(m[1].barlineFermata).toBeUndefined();
    });

    it('reads an inverted one as belonging below the staff', () => {
      const m = measures(
        twoBars('<barline location="right"><fermata type="inverted"/></barline>', ''),
      );

      expect(m[0].barlineFermata).toEqual({ placement: 'below' });
    });

    it('moves one on an opening barline to the previous measure, which is the same barline', () => {
      // The two spellings describe one barline, so only one of them survives into the model.
      const m = measures(twoBars('', '<barline location="left"><fermata/></barline>'));

      expect(m[0].barlineFermata).toEqual({});
      expect(m[1].barlineFermata).toBeUndefined();
    });

    it('leaves a score with no barline fermata alone', () => {
      expect(measures(twoBars('', ''))[0].barlineFermata).toBeUndefined();
    });
  });

  /**
   * A file with no `<beam>` elements is beamed on import. That used to run through a copy of
   * the rules that had drifted from `Measure.autoBeam` — most visibly around grace notes,
   * whose written value it counted as real time.
   */
  describe('auto-beaming on import', () => {
    const eighth = (step: string) =>
      `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>`;
    const graceEighth = `<note><grace slash="yes"/><pitch><step>B</step><octave>4</octave></pitch><type>eighth</type></note>`;

    const bar = (body: string) => `<?xml version="1.0"?>
      <score-partwise version="4.0">
        <part-list><score-part id="P1"><part-name>F</part-name></score-part></part-list>
        <part id="P1"><measure number="1">
          <attributes><divisions>4</divisions><key><fifths>0</fifths></key>
            <time><beats>4</beats><beat-type>4</beat-type></time>
            <clef><sign>G</sign><line>2</line></clef></attributes>
          ${body}
        </measure></part>
      </score-partwise>`;

    /**
     * How many notes each beam group holds, in the order the groups first appear.
     *
     * Tallied by group id rather than by adjacency: a grace note dropped into the middle of a
     * beat is not in the group, but it does not divide it either.
     */
    const groupSizes = (xml: string): number[] => {
      const voice = parser.parse(xml).parts[0].staves[0].measures[0].voices![0];
      const counts = new Map<number, number>();

      for (const ns of voice) {
        const group = ns.notes[0].beamGroup;
        if (group === undefined) continue;
        counts.set(group, (counts.get(group) ?? 0) + 1);
      }

      return [...counts.values()];
    };

    const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];

    it('beams eight eighths in 4/4 as two half-bars', () => {
      expect(groupSizes(bar(steps.map(eighth).join('')))).toEqual([4, 4]);
    });

    it('keeps the same grouping when a grace note is written among them', () => {
      // The grace takes no time. Counting its written eighth as real time shifted every beat
      // after it and split the bar as 3 + 4 with a note stranded at each end.
      const body = eighth(steps[0]) + graceEighth + steps.slice(1).map(eighth).join('');

      expect(groupSizes(bar(body))).toEqual([4, 4]);
    });

    it('does not beam a grace note to the principals around it', () => {
      const body = eighth(steps[0]) + graceEighth + steps.slice(1).map(eighth).join('');
      const voice = parser.parse(bar(body)).parts[0].staves[0].measures[0].voices![0];
      const grace = voice.find((ns) => ns.notes[0].grace)!;

      expect(grace.notes[0].beamGroup).toBeUndefined();
    });

    it('beams a run of grace notes together', () => {
      const graceSixteenth = (step: string) =>
        `<note><grace slash="yes"/><pitch><step>${step}</step><octave>5</octave></pitch><type>16th</type></note>`;
      const body =
        graceSixteenth('F') +
        graceSixteenth('G') +
        `<note><pitch><step>A</step><octave>5</octave></pitch><duration>16</duration><type>whole</type></note>`;
      const voice = parser.parse(bar(body)).parts[0].staves[0].measures[0].voices![0];

      expect(voice[0].notes[0].beamGroup).toBeDefined();
      expect(voice[0].notes[0].beamGroup).toEqual(voice[1].notes[0].beamGroup);
    });

    it('gives every group a safe integer id, and the two groups different ones', () => {
      // The ids used to come from `Math.random()`, so two unrelated groups could collide and
      // a system would draw one beam across both.
      const voice = parser.parse(bar(steps.map(eighth).join(''))).parts[0].staves[0].measures[0]
        .voices![0];

      for (const ns of voice) expect(Number.isSafeInteger(ns.notes[0].beamGroup)).toBe(true);
      expect(voice[0].notes[0].beamGroup).not.toEqual(voice[4].notes[0].beamGroup);
    });

    it('leaves a file that carries its own beams alone', () => {
      const beamed =
        `<note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type><beam number="1">begin</beam></note>` +
        `<note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type><beam number="1">end</beam></note>` +
        steps.slice(2).map(eighth).join('');

      expect(groupSizes(bar(beamed))).toEqual([2]);
    });
  });

  /**
   * A `<key>` with no `<fifths>` at all.
   *
   * MusicXML has two mutually exclusive ways of writing a key, and the parser only knew the
   * one: a non-traditional signature came in as C major, which is not a near miss — it is the
   * wrong signature over every bar of the piece.
   */
  describe('non-traditional key signatures', () => {
    const scoreWith = (key: string) =>
      parser.parse(`<?xml version="1.0" encoding="UTF-8"?>
        <score-partwise version="4.0">
          <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
          <part id="P1">
            <measure number="1">
              <attributes>
                <divisions>1</divisions>
                ${key}
                <time><beats>4</beats><beat-type>4</beat-type></time>
                <clef><sign>G</sign><line>2</line></clef>
              </attributes>
              <note>
                <pitch><step>C</step><octave>4</octave></pitch>
                <duration>4</duration>
                <type>whole</type>
              </note>
            </measure>
          </part>
        </score-partwise>`);

    it('reads the accidentals in the order they are written', () => {
      const score = scoreWith(`<key>
        <key-step>F</key-step><key-alter>1</key-alter>
        <key-step>B</key-step><key-alter>-1</key-alter>
      </key>`);

      expect(score.keySignature.accidentals).toEqual([
        { step: 3, alter: 1, accidental: undefined },
        { step: 6, alter: -1, accidental: undefined },
      ]);
    });

    it('keeps the sign the source asked for', () => {
      const score = scoreWith(`<key>
        <key-step>E</key-step><key-alter>-0.5</key-alter>
        <key-accidental>quarter-flat</key-accidental>
      </key>`);

      expect(score.keySignature.accidentals).toEqual([
        { step: 2, alter: -0.5, accidental: Accidental.QuarterFlat },
      ]);
    });

    it('pins an accidental to the octave <key-octave> names, by its position', () => {
      const score = scoreWith(`<key>
        <key-step>F</key-step><key-alter>1</key-alter>
        <key-step>B</key-step><key-alter>-1</key-alter>
        <key-octave number="2">3</key-octave>
      </key>`);

      expect(score.keySignature.accidentals?.map((acc) => acc.octave)).toEqual([undefined, 3]);
    });

    it('estimates a traditional key for the things that still want a number', () => {
      // Nothing can read this signature off the circle, but transposition and chord analysis
      // have only `fifths` to go on, so it is given the nearest thing to one.
      const score = scoreWith(`<key>
        <key-step>B</key-step><key-alter>-1</key-alter>
        <key-step>E</key-step><key-alter>-1</key-alter>
        <key-step>F</key-step><key-alter>1</key-alter>
      </key>`);

      expect(score.keySignature.fifths).toBe(-2);
    });

    it('still reads a traditional key as a bare number of fifths', () => {
      const score = scoreWith('<key><fifths>-3</fifths></key>');

      expect(score.keySignature).toEqual({ fifths: -3 });
    });

    it('governs the bar\u2019s accidentals as its own key', () => {
      // C is sharp in the signature, so a plain C has to be marked: read as C major it would
      // print nothing and sound the wrong note.
      const score = scoreWith(`<key>
        <key-step>C</key-step><key-alter>1</key-alter>
      </key>`);

      expect(score.parts[0].staves[0].measures[0].voices[0][0].notes[0].accidental).toBe(
        Accidental.Natural,
      );
    });
  });

  describe('page layout from <defaults>', () => {
    const scoreXml = (defaults: string) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <defaults>${defaults}</defaults>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
  </measure></part>
</score-partwise>`;

    it('reads the rastral the file states, in millimetres', () => {
      // 6.35mm to 40 tenths is 1.5875mm to a staff space; at 96 dpi that is 6 pixels.
      const score = parser.parse(
        scoreXml('<scaling><millimeters>6.35</millimeters><tenths>40</tenths></scaling>'),
      );

      expect(score.layout?.staffLineSpacing).toBeCloseTo(6, 1);
    });

    it('takes the paper the file was engraved on, by name where we stock it', () => {
      const score = parser.parse(
        scoreXml(
          '<scaling><millimeters>6.35</millimeters><tenths>40</tenths></scaling>' +
            '<page-layout><page-height>1760</page-height><page-width>1360</page-width></page-layout>',
        ),
      );

      // 1360 x 1760 tenths at 0.15875mm each is 215.9 x 279.4mm: US Letter.
      expect(score.layout?.paperSize).toBe('Letter');
      expect(score.layout?.orientation).toBe('portrait');
      expect(score.layout?.pageWidth).toBe(816);
    });

    it('prints the page with the margins the file states', () => {
      const score = parser.parse(
        scoreXml(
          '<scaling><millimeters>6.35</millimeters><tenths>40</tenths></scaling>' +
            '<page-layout><page-height>1760</page-height><page-width>1360</page-width>' +
            '<page-margins type="both"><left-margin>63</left-margin>' +
            '<right-margin>63</right-margin><top-margin>63</top-margin>' +
            '<bottom-margin>126</bottom-margin></page-margins></page-layout>',
        ),
      );

      // 63 tenths at 0.15875mm each is 10mm, which is 37.8 pixels at 96 dpi.
      expect(score.layout?.marginTop).toBe(38);
      expect(score.layout?.marginBottom).toBe(76);
      expect(score.layout?.marginLeft).toBe(38);
    });

    it('keeps its own margins when the file asks for a frame with no page left in it', () => {
      const score = parser.parse(
        scoreXml(
          '<scaling><millimeters>6.35</millimeters><tenths>40</tenths></scaling>' +
            '<page-layout><page-height>1760</page-height><page-width>1360</page-width>' +
            '<page-margins type="both"><left-margin>0</left-margin><right-margin>0</right-margin>' +
            '<top-margin>900</top-margin><bottom-margin>900</bottom-margin></page-margins>' +
            '</page-layout>',
        ),
      );

      expect(score.layout?.marginTop).toBeUndefined();
      expect(score.layout?.marginBottom).toBeUndefined();
    });

    it('keeps a page we do not stock at its own size, and notices it is on its side', () => {
      const score = parser.parse(
        scoreXml(
          '<scaling><millimeters>7.0</millimeters><tenths>40</tenths></scaling>' +
            '<page-layout><page-height>1000</page-height><page-width>1600</page-width></page-layout>',
        ),
      );

      expect(score.layout?.paperSize).toBe('Custom');
      expect(score.layout?.orientation).toBe('landscape');
      expect(score.layout?.pageWidth).toBeGreaterThan(score.layout?.pageHeight ?? 0);
    });

    it('ignores scaling that would make the staff unreadable', () => {
      const score = parser.parse(
        scoreXml('<scaling><millimeters>0.2</millimeters><tenths>40</tenths></scaling>'),
      );

      expect(score.layout?.staffLineSpacing).toBeUndefined();
    });

    /** FIV-P1: a full score's small rastral is clamped, and its paper still read. */
    it('clamps a staff smaller than we draw, and keeps the paper it was measured on', () => {
      const score = parser.parse(
        scoreXml(
          '<scaling><millimeters>3.056</millimeters><tenths>40</tenths></scaling>' +
            '<page-layout><page-height>4654</page-height><page-width>2826</page-width></page-layout>',
        ),
      );

      expect(score.layout?.staffLineSpacing).toBe(3);
      expect(score.layout?.pageWidth).toBe(816);
      expect(score.layout?.pageHeight).toBe(1344);
    });

    it('says nothing when the file states no scaling', () => {
      const score = parser.parse(scoreXml(''));
      // Only the tempo flag of a file with no metronome mark: no page, no staff size.
      const { hideScoreTempo: _tempo, ...page } = score.layout ?? {};

      expect(page).toEqual({});
    });
  });
});

describe('a voice that stops before the end of its bar', () => {
  const parser = new MusicXMLParser(new DOMParser());

  const twoVoices = (secondVoice: string) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
    ${[0, 1, 2, 3]
      .map(
        () =>
          '<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>' +
          '<voice>1</voice><type>quarter</type></note>',
      )
      .join('')}
    <backup><duration>4</duration></backup>
    ${secondVoice}
  </measure></part>
</score-partwise>`;

  const restsIn = (score: ReturnType<typeof parser.parse>, voiceIndex: number) =>
    score.parts[0].staves[0].measures[0].voices[voiceIndex].filter((ns) =>
      ns.notes.some((n) => n.isRest),
    );

  it('is left silent where another voice counts the bar out', () => {
    const score = parser.parse(
      twoVoices(
        '<note><pitch><step>G</step><octave>5</octave></pitch><duration>1</duration>' +
          '<voice>2</voice><type>quarter</type></note>',
      ),
    );

    // Op. 27's melody enters on one crotchet over a bar of triplets, and its file says just
    // that. Filling the voice out printed a crotchet rest and a minim rest over the
    // accompaniment, which no edition of it has.
    expect(restsIn(score, 1)).toHaveLength(0);
  });

  it('still gets the rests that put a later note on its beat', () => {
    const score = parser.parse(
      twoVoices(
        '<note><rest/><duration>2</duration><voice>2</voice><type>half</type></note>' +
          '<note><pitch><step>G</step><octave>5</octave></pitch><duration>1</duration>' +
          '<voice>2</voice><type>quarter</type></note>',
      ),
    );

    expect(restsIn(score, 1).length).toBeGreaterThan(0);
  });

  it('is filled out when nothing else accounts for the bar', () => {
    const quarters = (count: number) =>
      Array.from(
        { length: count },
        () =>
          '<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>' +
          '<type>quarter</type></note>',
      ).join('');

    // Not the first bar: one short of the metre there is a pickup, which is never padded.
    const score = parser.parse(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      ${quarters(4)}
    </measure>
    <measure number="2">${quarters(1)}</measure>
  </part>
</score-partwise>`);

    expect(
      score.parts[0].staves[0].measures[1].voices[0].filter((ns) => ns.notes.some((n) => n.isRest))
        .length,
    ).toBeGreaterThan(0);
  });

  it('parses circle-x notehead shape', () => {
    const score = parser.parse(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Drums</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note>
        <pitch><step>G</step><octave>5</octave></pitch>
        <duration>1</duration>
        <voice>1</voice>
        <type>quarter</type>
        <notehead>circle-x</notehead>
      </note>
    </measure>
  </part>
</score-partwise>`);
    const note = score.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.notehead).toBe(NoteheadShape.CircleX);
  });

  it('parses vibrato notations', () => {
    const score = parser.parse(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note>
        <pitch><step>A</step><octave>4</octave></pitch>
        <duration>1</duration>
        <voice>1</voice>
        <type>quarter</type>
        <notations>
          <ornaments>
            <vibrato type="single"/>
          </ornaments>
        </notations>
      </note>
    </measure>
  </part>
</score-partwise>`);
    const note = score.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.vibrato).toBe('single');
  });

  it('parses pedal stop/release', () => {
    const score = parser.parse(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <direction placement="below">
        <direction-type>
          <pedal type="stop"/>
        </direction-type>
      </direction>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>1</duration>
        <voice>1</voice>
        <type>quarter</type>
      </note>
    </measure>
  </part>
</score-partwise>`);
    const note = score.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.pedal?.placement).toBe('stop');
  });

  it('automatically detects multiple movements, assigns Roman numerals, and adds page breaks', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <direction><direction-type><words>Allegro</words></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
      <barline location="right"><bar-style>light-heavy</bar-style></barline>
    </measure>
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <direction><direction-type><words>Andante</words></direction-type></direction>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
      <barline location="right"><bar-style>light-heavy</bar-style></barline>
    </measure>
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <direction><direction-type><words>Presto</words></direction-type></direction>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
      <barline location="right"><bar-style>light-heavy</bar-style></barline>
    </measure>
  </part>
</score-partwise>`;
    const score = parser.parse(xml);
    expect(score.parts[0].staves[0].measures.length).toBe(3);

    // Movement 1
    const m0 = score.parts[0].staves[0].measures[0];
    expect(m0.movementNumber).toBe('I');
    expect(m0.movementTitle).toBe('Allegro');
    expect(m0.pageBreak).toBe(true); // page break before movement 2

    // Movement 2
    const m1 = score.parts[0].staves[0].measures[1];
    expect(m1.movementNumber).toBe('II');
    expect(m1.movementTitle).toBe('Andante');
    expect(m1.pageBreak).toBe(true); // page break before movement 3

    // Movement 3
    const m2 = score.parts[0].staves[0].measures[2];
    expect(m2.movementNumber).toBe('III');
    expect(m2.movementTitle).toBe('Presto');
    expect(m2.pageBreak).toBeFalsy();

    // Verify measureMetadata on score JSON
    expect(score.measureMetadata?.[0].movementNumber).toBe('I');
    expect(score.measureMetadata?.[1].movementNumber).toBe('II');
    expect(score.measureMetadata?.[2].movementNumber).toBe('III');
  });
});

/**
 * EYE-T1: a file that writes no metronome mark opens with none. The default 120 was printed as
 * if the composer had written it — over a *Larghetto* the file plays at 80.
 */
describe('a score with no metronome mark', () => {
  const parser = new MusicXMLParser(new DOMParser());
  const withDirection = (direction: string) => `<?xml version="1.0"?>
    <score-partwise version="4.0">
      <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
      <part id="P1"><measure number="1">
        <attributes><divisions>1</divisions><clef><sign>G</sign><line>2</line></clef></attributes>
        ${direction}
        <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note>
      </measure></part>
    </score-partwise>`;

  it('hides the opening tempo mark and plays at the tempo the file sounds', () => {
    const score = parser.parse(
      withDirection(`<direction placement="above"><direction-type><words>Larghetto</words></direction-type>
        <sound tempo="80"/></direction>`),
    );

    expect(score.layout?.hideScoreTempo).toBe(true);
    expect(score.bpm).toBe(80);
  });

  it('keeps a written metronome mark', () => {
    const score = parser.parse(
      withDirection(`<direction placement="above"><direction-type><metronome>
        <beat-unit>quarter</beat-unit><per-minute>66</per-minute></metronome></direction-type></direction>`),
    );

    expect(score.layout?.hideScoreTempo).toBeUndefined();
    expect(score.bpm).toBe(66);
  });

  describe('concert pitch handling', () => {
    const makeScoreXml = (
      concertScoreTag: string,
      hasTranspose: boolean,
    ) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  ${concertScoreTag ? `<defaults>${concertScoreTag}</defaults>` : ''}
  <part-list>
    <score-part id="P1">
      <part-name>Bb Trumpet</part-name>
      ${concertScoreTag ? '<for-part><part-transpose><chromatic>-2</chromatic></part-transpose></for-part>' : ''}
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
        ${hasTranspose ? '<transpose><chromatic>-2</chromatic></transpose>' : ''}
      </attributes>
      <note>
        <pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch>
        <duration>4</duration>
        <type>whole</type>
      </note>
    </measure>
  </part>
</score-partwise>`;

    it('sets isConcertPitch to false when concert-score is absent', () => {
      const score = parser.parse(makeScoreXml('', true));
      expect(score.isConcertPitch).toBe(false);
      expect(score.parts[0].instrument?.transposition).toBe(-2);
      // Notes stay as written in the XML
      const note = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];
      expect(note.pitch?.midiNumber).toBe(58);
    });

    it('sets isConcertPitch to true and converts concert notes to written notes when concert-score is present', () => {
      const score = parser.parse(makeScoreXml('<concert-score/>', false));
      expect(score.isConcertPitch).toBe(true);
      expect(score.parts[0].instrument?.transposition).toBe(-2);
      // Concert pitch Bb3 (58) converted to written pitch C4 (60)
      const note = score.parts[0].staves[0].measures[0].voices![0][0].notes[0];
      expect(note.pitch?.midiNumber).toBe(60);
    });
  });

  describe('choral part-name classification (QUE-1)', () => {
    it('classifies Sopraan, Alt, Tenor, Bas with default Piano MIDI program as vocal parts', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Sopraan</part-name><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>
    <score-part id="P2"><part-name>Alt</part-name><midi-instrument id="P2-I1"><midi-program>1</midi-program></midi-instrument></score-part>
    <score-part id="P3"><part-name>Tenor</part-name><midi-instrument id="P3-I1"><midi-program>1</midi-program></midi-instrument></score-part>
    <score-part id="P4"><part-name>Bas</part-name><midi-instrument id="P4-I1"><midi-program>1</midi-program></midi-instrument></score-part>
  </part-list>
  <part id="P1"><measure number="1"><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P2"><measure number="1"><note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P3"><measure number="1"><note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P4"><measure number="1"><note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
</score-partwise>`;
      const score = parser.parse(xml);
      expect(score.parts.map((p) => p.instrument?.family)).toEqual([
        'voice',
        'voice',
        'voice',
        'voice',
      ]);
    });

    it('classifies Canto, Alto, Tenor, Basso with lyrics as vocal parts even when assigned wind MIDI programs', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Canto</part-name><midi-instrument id="P1-I1"><midi-program>69</midi-program></midi-instrument></score-part>
    <score-part id="P2"><part-name>Alto</part-name><midi-instrument id="P2-I1"><midi-program>72</midi-program></midi-instrument></score-part>
    <score-part id="P3"><part-name>Tenor</part-name><midi-instrument id="P3-I1"><midi-program>72</midi-program></midi-instrument></score-part>
    <score-part id="P4"><part-name>Basso</part-name><midi-instrument id="P4-I1"><midi-program>71</midi-program></midi-instrument></score-part>
  </part-list>
  <part id="P1"><measure number="1"><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type><lyric number="1"><text>La</text></lyric></note></measure></part>
  <part id="P2"><measure number="1"><note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><lyric number="1"><text>La</text></lyric></note></measure></part>
  <part id="P3"><measure number="1"><note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><lyric number="1"><text>La</text></lyric></note></measure></part>
  <part id="P4"><measure number="1"><note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><type>whole</type><lyric number="1"><text>La</text></lyric></note></measure></part>
</score-partwise>`;
      const score = parser.parse(xml);
      expect(score.parts.map((p) => p.instrument?.family)).toEqual([
        'voice',
        'voice',
        'voice',
        'voice',
      ]);
    });
  });

  describe('MuseScore split <per-minute> digits', () => {
    it('recombines split digits when they match <sound tempo> and strips the stray leading digits', () => {
      const score = parser.parse(
        withDirection(`<direction placement="above">
          <direction-type><words>Andante  </words></direction-type>
          <direction-type>
            <metronome parentheses="no">
              <beat-unit>quarter</beat-unit>
              <per-minute>7</per-minute>
            </metronome>
          </direction-type>
          <direction-type>
            <words>6 (</words>
            <words font-family="MScore Text">&#xECA7;</words>
            <words>=</words>
            <words font-family="MScore Text">&#xECA5;</words>
            <words>)</words>
            <words>Entrance of the Parents</words>
          </direction-type>
          <sound tempo="76" />
        </direction>`),
      );

      const measure = score.parts[0].staves[0].measures[0];
      expect(measure.tempo?.bpm).toBe(76);
      expect(measure.tempo?.text).toBe('Andante');
      expect(measure.systemText).not.toMatch(/^6\b/);
    });

    it('recombines split digits for dotted beat units against quarter-note <sound tempo>', () => {
      const score = parser.parse(
        withDirection(`<direction placement="above">
          <direction-type>
            <metronome>
              <beat-unit>quarter</beat-unit>
              <beat-unit-dot />
              <per-minute>1</per-minute>
            </metronome>
          </direction-type>
          <direction-type><words>20</words></direction-type>
          <sound tempo="180" />
        </direction>`),
      );

      const measure = score.parts[0].staves[0].measures[0];
      expect(measure.tempo?.bpm).toBe(120);
      expect(measure.systemText).toBeUndefined();
    });

    it('recombines implausibly low <per-minute> with flush trailing digits when <sound tempo> is absent', () => {
      const score = parser.parse(
        withDirection(`<direction placement="above">
          <direction-type>
            <metronome>
              <beat-unit>quarter</beat-unit>
              <per-minute>7</per-minute>
            </metronome>
          </direction-type>
          <direction-type><words>6</words></direction-type>
        </direction>`),
      );

      const measure = score.parts[0].staves[0].measures[0];
      expect(measure.tempo?.bpm).toBe(76);
      expect(measure.systemText).toBeUndefined();
    });

    it('does not alter a normal <per-minute> followed by unrelated numbered words', () => {
      const score = parser.parse(
        withDirection(`<direction placement="above">
          <direction-type>
            <metronome>
              <beat-unit>quarter</beat-unit>
              <per-minute>120</per-minute>
            </metronome>
          </direction-type>
          <direction-type><words>1st time only</words></direction-type>
          <sound tempo="120" />
        </direction>`),
      );

      const measure = score.parts[0].staves[0].measures[0];
      expect(measure.tempo?.bpm).toBe(120);
      expect(measure.systemText).toBe('1st time only');
    });

    it('prefers an explicit instrument name over a conflicting same-family MIDI program', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1">
      <part-name>Clarinetto I in A</part-name>
      <score-instrument id="P1-I1"><instrument-name>A Clarinet</instrument-name></score-instrument>
      <midi-instrument id="P1-I1"><midi-program>23</midi-program></midi-instrument>
    </score-part>
    <score-part id="P2">
      <part-name>Clarinetto Basso</part-name>
      <score-instrument id="P2-I1"><instrument-name>Bass Clarinet</instrument-name></score-instrument>
      <midi-instrument id="P2-I1"><midi-program>27</midi-program></midi-instrument>
    </score-part>
  </part-list>
  <part id="P1"><measure number="1"><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P2"><measure number="1"><note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
</score-partwise>`;
      const score = parser.parse(xml);
      expect(score.parts[0].instrument?.sound).toBe('clarinet');
      expect(score.parts[1].instrument?.sound).toBe('bass-clarinet');
    });
  });
});
