import {
  Accidental,
  Arpeggio,
  Articulation,
  Clef,
  Duration,
  GlissandoType,
  HairpinType,
  InstrumentPreset,
  KeySignature,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
  Syllabic,
} from '@scorelabs/core';
import fs from 'fs';
import { JSDOM } from 'jsdom';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, test } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Setup DOM for Node.js
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
  url: 'http://localhost',
});
global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
global.Element = dom.window.Element as unknown as typeof Element;
global.Document = dom.window.Document as unknown as typeof Document;
global.Node = dom.window.Node as unknown as typeof Node;

describe('MusicXML Exporter', () => {
  test('should export the 1880 score and preserve key identity fields', async () => {
    // Navigate from packages/viewer/test/exporters to project root
    const projectRoot = path.resolve(__dirname, '../../../../');
    const originalFile = path.join(
      projectRoot,
      '1880_1_extracted/QmUMDL8P1tS2AiXiV8xcbEL3eRd4sY8y3Br4YCUpt4ZV1C.xml',
    );

    if (!fs.existsSync(originalFile)) {
      console.warn('Original test file not found at expected path:', originalFile);
      return;
    }

    const originalXml = fs.readFileSync(originalFile, 'utf8');

    const parser = new MusicXMLParser();
    const scoreData = parser.parse(originalXml);
    const score = Score.fromJSON(scoreData);

    const exportedXml = MusicXMLExporter.export(score);

    const outputPath = path.join(projectRoot, 'exported_1880_1.xml');
    fs.writeFileSync(outputPath, exportedXml);

    console.log(`Exported XML written to ${outputPath}`);

    // Core structural checks
    expect(exportedXml).toContain('<?xml');
    expect(exportedXml).toContain('<score-partwise');
    expect(exportedXml).toContain('6 Mélodies et une havanaise'); // Title
    expect(exportedXml).toContain('Pauline Viardot (1821 -1910)');
    expect(exportedXml).toContain('<lyric');
    expect(exportedXml).toContain('Je');
    expect(exportedXml).toContain('suis');
    expect(exportedXml).toContain('tris');
  });

  /**
   * A non-traditional signature has no `<fifths>` to write, and writing one anyway would make
   * every reader take the nearest traditional key and drop the signature the piece is in.
   */
  describe('non-traditional key signatures', () => {
    const MIXED: KeySignature = {
      fifths: 2,
      accidentals: [
        { step: 3, alter: 1 },
        { step: 6, alter: -1, octave: 3 },
      ],
    };

    const bar = () => new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60))])]]);

    const exported = (key: KeySignature) =>
      MusicXMLExporter.export(
        new Score('Custom', '', key, [new Part('Piano', [new Staff(Clef.Treble, [bar()])])]),
      );

    test('writes the accidentals out instead of a number of fifths', () => {
      const xml = exported(MIXED);

      expect(xml).toContain('<key-step>F</key-step>');
      expect(xml).toContain('<key-alter>1</key-alter>');
      expect(xml).toContain('<key-step>B</key-step>');
      expect(xml).toContain('<key-alter>-1</key-alter>');
      expect(xml).toContain('<key-octave number="2">3</key-octave>');
      expect(xml).not.toContain('<fifths>');
    });

    test('still writes a traditional key as a number of fifths', () => {
      const xml = exported({ fifths: -3 });

      expect(xml).toContain('<fifths>-3</fifths>');
      expect(xml).not.toContain('<key-step>');
    });

    test('survives a round trip', () => {
      const parsed = new MusicXMLParser().parse(exported(MIXED));

      expect(parsed.keySignature.accidentals).toEqual([
        { step: 3, alter: 1, accidental: undefined },
        { step: 6, alter: -1, accidental: undefined, octave: 3 },
      ]);
    });
  });

  describe('staff text', () => {
    const scoreWith = (measure: Measure) =>
      new Score('Words', '', { fifths: 0 }, [
        new Part('Violin', [new Staff(Clef.Treble, [measure])]),
      ]);
    const whole = () => new NoteSet([new Note(Duration.Whole, new Pitch(60))]);

    test('escapes the words, so an ampersand does not break the file', () => {
      const xml = MusicXMLExporter.export(
        scoreWith(new Measure([[whole().withStaffText('rit. & dim.')]])),
      );

      expect(xml).toContain('<words font-style="italic">rit. &amp; dim.</words>');
      expect(new MusicXMLParser().parse(xml)).toBeTruthy();
    });

    test('writes text stored on the bar by older scores', () => {
      const xml = MusicXMLExporter.export(
        scoreWith(new Measure([[whole()]]).withStaffText('dolce')),
      );

      expect(xml).toContain('<words font-style="italic">dolce</words>');
    });
  });

  describe('voices and staves', () => {
    const q = (midi: number) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);
    const h = (midi: number) => new NoteSet([new Note(Duration.Half, new Pitch(midi))]);

    const onsets = (score: Score, staff: number, voice: number) => {
      const m = score.parts[0].staves[staff].measures[0];
      return (m.voices[voice] ?? []).map((ns, i) => [
        ns.isRest ? 'r' : ns.notes[0].pitch?.midiNumber,
        m.getNoteOffset(voice, i),
      ]);
    };

    test('rewinds with <backup> before a second voice, so both start on beat one', () => {
      const measure = new Measure([
        [q(76), q(76), q(76), q(76)],
        [h(60), h(64)],
      ]);
      const score = new Score('V', '', { fifths: 0 }, [
        new Part('P', [new Staff(Clef.Treble, [measure])]),
      ]);
      const xml = MusicXMLExporter.export(score);

      // A bar of 4/4 at 256 divisions: the first voice runs 1024 ticks, so the second rewinds them.
      expect(xml).toContain('<backup>');
      expect(xml).toMatch(/<backup>\s*<duration>1024<\/duration>\s*<\/backup>/);

      const back = Score.fromJSON(new MusicXMLParser().parse(xml));
      expect(onsets(back, 0, 1)).toEqual([
        [60, 0],
        [64, 2],
      ]);
    });

    test('writes grace notes as graces, taking no time', () => {
      const grace = new NoteSet([new Note(Duration.Eighth, new Pitch(74)).withGrace(true)]);
      const measure = new Measure([
        [grace, q(72), q(72), q(72), q(72)],
        [h(48), h(48)],
      ]);
      const score = new Score('G', '', { fifths: 0 }, [
        new Part('P', [new Staff(Clef.Treble, [measure])]),
      ]);
      const xml = MusicXMLExporter.export(score);

      expect(xml).toContain('<grace slash="yes"/>');
      // The grace note's <note> has no <duration>, and the rewind is the bar's four beats only.
      const graceNote = xml.slice(
        xml.indexOf('<grace'),
        xml.indexOf('</note>', xml.indexOf('<grace')),
      );
      expect(graceNote).not.toContain('<duration>');
      expect(xml).toMatch(/<backup>\s*<duration>1024<\/duration>/);

      const back = Score.fromJSON(new MusicXMLParser().parse(xml));
      const voice = back.parts[0].staves[0].measures[0].voices[0];
      expect(voice[0].notes[0].isGrace).toBe(true);
      expect(voice.filter((ns) => !ns.notes[0].isGrace)).toHaveLength(4);
      expect(onsets(back, 0, 1)).toEqual([
        [48, 0],
        [48, 2],
      ]);
    });

    test('rewinds before the second staff of a grand staff', () => {
      const score = new Score('G', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [new Measure([[q(72), q(74), q(76), q(77)]])]),
          new Staff(Clef.Bass, [new Measure([[h(48), h(43)]])]),
        ]),
      ]);
      const xml = MusicXMLExporter.export(score);
      expect(xml).toContain('<backup>');

      const back = Score.fromJSON(new MusicXMLParser().parse(xml));
      expect(onsets(back, 1, 0)).toEqual([
        [48, 0],
        [43, 2],
      ]);
    });
  });

  describe('transposition and concert pitch', () => {
    const makeTrumpetScore = (isConcertPitch?: boolean) => {
      // Written C5 (MIDI 72, step 0, octave 5)
      const note = new Note(Duration.Quarter, new Pitch(72, 0, 0, 5));
      const measure = new Measure([[[note].map((n) => new NoteSet([n]))[0]]], { fifths: 0 });
      const instrument = PRESET_INSTRUMENTS[InstrumentPreset.Trumpet];
      const part = new Part('Trumpet', [new Staff(Clef.Treble, [measure])], undefined, instrument);
      const score = new Score('Trumpet Score', '', { fifths: 0 }, [part]);
      return isConcertPitch !== undefined ? score.withIsConcertPitch(isConcertPitch) : score;
    };

    test('exports <transpose> for transposing instruments in transposed pitch', () => {
      const score = makeTrumpetScore(false);
      const xml = MusicXMLExporter.export(score);

      expect(xml).toContain('<transpose>');
      expect(xml).toContain('<diatonic>-1</diatonic>');
      expect(xml).toContain('<chromatic>-2</chromatic>');
      expect(xml).not.toContain('<concert-score/>');
      // Written note is preserved as C5
      expect(xml).toContain('<step>C</step>');
      expect(xml).toContain('<octave>5</octave>');
    });

    test('exports <octave-change> for transpositions spanning an octave', () => {
      const note = new Note(Duration.Quarter, new Pitch(72, 0, 0, 5));
      const measure = new Measure([[[note].map((n) => new NoteSet([n]))[0]]], { fifths: 0 });
      // Tenor Sax: -14 semitones (Major 9th down: -2 chromatic, -1 octave, -1 diatonic)
      const instrument = PRESET_INSTRUMENTS[InstrumentPreset.TenorSax];
      const part = new Part('Tenor', [new Staff(Clef.Treble, [measure])], undefined, instrument);
      const score = new Score('Tenor Score', '', { fifths: 0 }, [part]);
      const xml = MusicXMLExporter.export(score);

      expect(xml).toContain('<transpose>');
      expect(xml).toContain('<diatonic>-1</diatonic>');
      expect(xml).toContain('<chromatic>-2</chromatic>');
      expect(xml).toContain('<octave-change>-1</octave-change>');
    });

    test('exports <concert-score/> and sounding pitches when isConcertPitch is true', () => {
      const score = makeTrumpetScore(true);
      const xml = MusicXMLExporter.export(score);

      expect(xml).toContain('<defaults>');
      expect(xml).toContain('<concert-score/>');
      // Transposition is still included for part extraction
      expect(xml).toContain('<transpose>');
      // Note is exported at sounding pitch (Bb4)
      expect(xml).toContain('<step>B</step>');
      expect(xml).toContain('<alter>-1</alter>');
      expect(xml).toContain('<octave>4</octave>');
    });

    test('writes a transposed key within seven sharps or flats', () => {
      // The written key of a transposing part in a concert-C score. `fifths - transposition * 7`
      // unreduced wrote these as 14, 63 and -168.
      const writtenFifths = (preset: InstrumentPreset): string | undefined => {
        const measure = new Measure([
          [new NoteSet([new Note(Duration.Whole, new Pitch(72, 0, 0, 5))])],
        ]);
        const part = new Part(
          'P',
          [new Staff(Clef.Treble, [measure])],
          undefined,
          PRESET_INSTRUMENTS[preset],
        );
        const xml = MusicXMLExporter.export(new Score('S', '', { fifths: 0 }, [part]));
        return /<fifths>(-?\d+)<\/fifths>/.exec(xml)?.[1];
      };

      expect(writtenFifths(InstrumentPreset.Clarinet)).toBe('2'); // B-flat: D major
      expect(writtenFifths(InstrumentPreset.AltoSax)).toBe('3'); // E-flat: A major
      expect(writtenFifths(InstrumentPreset.FrenchHorn)).toBe('1'); // F: G major
      // Whole octaves change no key.
      expect(writtenFifths(InstrumentPreset.Xylophone)).toBe('0');
      expect(writtenFifths(InstrumentPreset.Glockenspiel)).toBe('0');
    });

    test('round-trips concert score through MusicXMLParser', () => {
      const score = makeTrumpetScore(true);
      const xml = MusicXMLExporter.export(score);

      const parsed = new MusicXMLParser().parse(xml);
      const reimported = Score.fromJSON(parsed);

      expect(reimported.isConcertPitch).toBe(true);
      expect(reimported.parts[0].instrument?.transposition).toBe(-2);
      // Stored notes in ScoreLabs are converted back to written pitch (C5)
      const firstNote = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
      expect(firstNote.pitch?.step).toBe(0); // C
      expect(firstNote.pitch?.octave).toBe(5);
    });
  });

  describe('extended notation round-trip', () => {
    test('round-trips pickup, polymeter, unmetered, slash notation, multi-rest, staff size, and metric modulation', () => {
      const m0 = new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(60))])]])
        .withPickup(true)
        .withSlashNotation(true);
      const m1 = new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]])
        .withUnmetered(true)
        .withMultiMeasureRestCount(4);
      const p1Staff = new Staff(Clef.Treble8vaBassa, [m0, m1]).withSizeScale(0.75);
      const p2m0 = new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(48))])]]);
      const p2m1 = new Measure([
        [new NoteSet([new Note(Duration.Whole, new Pitch(48))])],
      ]).withTimeSignature({ beats: 3, beatType: 4, symbol: 'common' });
      const p2Staff = new Staff(Clef.Bass8vaBassa, [p2m0, p2m1]);

      const score = new Score(
        'Extended',
        '',
        { fifths: 0 },
        [new Part('Tenor', [p1Staff]), new Part('Bass', [p2Staff])],
        120,
        Duration.Quarter,
        '',
        '',
        false,
        '',
        undefined,
        '',
        0,
        {},
        [
          {
            repeats: [],
            isPickup: true,
            systemBreak: false,
            pageBreak: false,
            timeSignature: { beats: 2, beatType: 2, symbol: 'cut' },
            systemBlock: 'Intro Box',
            tempo: {
              bpm: 120,
              duration: Duration.Quarter,
              metricModulation: {
                fromDuration: Duration.Quarter,
                fromDots: 1,
                toDuration: Duration.Half,
              },
            },
          },
          {
            repeats: [],
            isPickup: false,
            systemBreak: false,
            pageBreak: false,
          },
        ],
      );

      const xml = MusicXMLExporter.export(score);
      expect(xml).toContain('implicit="yes"');
      expect(xml).toContain('symbol="cut"');
      expect(xml).toContain('<senza-misura/>');
      expect(xml).toContain('<slash type="start" use-stems="yes"/>');
      expect(xml).toContain('<multiple-rest>4</multiple-rest>');
      expect(xml).toContain('<staff-size>75</staff-size>');
      expect(xml).toContain('<clef-octave-change>-1</clef-octave-change>');
      expect(xml).toContain('enclosure="rectangle">Intro Box</words>');

      const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
      expect(reimported.measureMetadata[0]?.isPickup).toBe(true);
      expect(reimported.measureMetadata[0]?.systemBlock).toBe('Intro Box');
      expect(reimported.measureMetadata[0]?.tempo?.metricModulation).toEqual({
        fromDuration: Duration.Quarter,
        fromDots: 1,
        toDuration: Duration.Half,
        toDots: undefined,
      });
      expect(reimported.parts[0].staves[0].sizeScale).toBe(0.75);
      expect(reimported.parts[0].staves[0].clef).toBe(Clef.Treble8vaBassa);
      expect(reimported.parts[1].staves[0].clef).toBe(Clef.Bass8vaBassa);
      expect(reimported.parts[0].staves[0].measures[0].slashNotation).toBe(true);
      expect(reimported.parts[0].staves[0].measures[1].unmetered).toBe(true);
      expect(reimported.parts[0].staves[0].measures[1].multiMeasureRestCount).toBe(4);
      expect(reimported.parts[1].staves[0].measures[1].timeSignature?.beats).toBe(3);
    });

    test('round-trips quarter-tone accidentals, laissez vibrer, glissando, arpeggio, portato/legato, and technical marks', () => {
      const n1 = new Note(Duration.Quarter, new Pitch(60.5, 0, 0.5, 4))
        .withAccidental(Accidental.QuarterSharp)
        .withAccidentalDisplay({ cautionary: true, bracketed: true })
        .withNoteheadDisplay({ bracketed: true })
        .withColor('#ff0000')
        .withCue(true)
        .withLaissezVibrer(true)
        .withArticulations([Articulation.Portato, Articulation.Legato])
        .withOrnamentDetails({
          wavyLine: { type: 'start', number: 1 },
          accidentalMarks: [{ accidental: Accidental.QuarterFlat, placement: 'above' }],
        })
        .withGlissando({ type: GlissandoType.Straight, placement: 'start' })
        .withArpeggio(Arpeggio.Up)
        .withSticking('L')
        .withTremoloPicking(2)
        .withSecondaryBeamBreak(true)
        .withPalmMute('start')
        .withLetRing('single')
        .withTapping(true)
        .withRake(true)
        .withSlide({ type: 'in-above' })
        .withHairpin({ type: HairpinType.Crescendo, placement: 'start', style: 'text' })
        .withLyrics([{ text: 'la', syllabic: Syllabic.Single, isExtension: true }]);

      const n2 = new Note(Duration.Quarter, new Pitch(62, 1, 0, 4))
        .withGlissando({ type: GlissandoType.Straight, placement: 'stop' })
        .withArpeggio(Arpeggio.NonArpeggiate)
        .withNotehead(NoteheadShape.Do)
        .withWhammyBar('dive')
        .withPalmMute('stop')
        .withHairpin({ type: HairpinType.Crescendo, placement: 'stop', style: 'text' });

      const measure = new Measure([[new NoteSet([n1]), new NoteSet([n2])]]);
      const score = new Score('Notes', '', { fifths: 0 }, [
        new Part('Guitar', [new Staff(Clef.Treble, [measure])]),
      ]);

      const xml = MusicXMLExporter.export(score);
      const back = Score.fromJSON(new MusicXMLParser().parse(xml));
      const bn1 = back.parts[0].staves[0].measures[0].voices[0][0].notes[0];
      const bn2 = back.parts[0].staves[0].measures[0].voices[0][1].notes[0];

      expect(bn1.accidental).toBe(Accidental.QuarterSharp);
      expect(bn1.pitch?.alter).toBe(0.5);
      expect(bn1.accidentalDisplay?.cautionary).toBe(true);
      expect(bn1.accidentalDisplay?.bracketed).toBe(true);
      expect(bn1.noteheadDisplay?.bracketed).toBe(true);
      expect(bn1.color).toBe('#ff0000');
      expect(bn1.isCue).toBe(true);
      expect(bn1.laissezVibrer).toBe(true);
      expect(bn1.articulations).toContain(Articulation.Portato);
      expect(bn1.articulations).toContain(Articulation.Legato);
      expect(bn1.ornamentDetails?.wavyLine?.type).toBe('start');
      expect(bn1.ornamentDetails?.accidentalMarks?.[0]?.accidental).toBe(Accidental.QuarterFlat);
      expect(bn1.glissando).toEqual({ type: GlissandoType.Straight, placement: 'start' });
      expect(bn1.arpeggio).toBe(Arpeggio.Up);
      expect(bn1.sticking).toBe('L');
      expect(bn1.tremoloPicking).toBe(2);
      expect(bn1.secondaryBeamBreak).toBe(true);
      expect(bn1.palmMute).toBe('start');
      expect(bn1.letRing).toBe('single');
      expect(bn1.tapping).toBe(true);
      expect(bn1.rake).toBe(true);
      expect(bn1.slide?.type).toBe('in-above');
      expect(bn1.hairpin?.style).toBe('text');
      expect(bn1.allLyrics[0]?.isExtension).toBe(true);

      expect(bn2.glissando).toEqual({ type: GlissandoType.Straight, placement: 'stop' });
      expect(bn2.arpeggio).toBe(Arpeggio.NonArpeggiate);
      expect(bn2.notehead).toBe(NoteheadShape.Do);
      expect(bn2.whammyBar).toBe('dive');
      expect(bn2.palmMute).toBe('stop');
    });
  });
});
