import { describe, expect, it } from 'vitest';

import { DrumVoice } from '../../audio/engine/DrumKit';
import { resolveDrumVoice } from '../../audio/engine/drumMap';
import { buildPerformance } from '../../audio/performance/buildPerformance';
import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import {
  Clef,
  Duration,
  InstrumentPreset,
  NoteheadShape,
  Ornament,
  percussionMapFor,
} from '../../models/types';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

const DRUM_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1">
      <part-name>Drums</part-name>
      <score-instrument id="P1-I36"><instrument-name>Bass Drum 1</instrument-name></score-instrument>
      <score-instrument id="P1-I38"><instrument-name>Acoustic Snare</instrument-name></score-instrument>
      <score-instrument id="P1-I42"><instrument-name>Closed Hi Hat</instrument-name></score-instrument>
      <score-instrument id="P1-I49"><instrument-name>Crash Cymbal 1</instrument-name></score-instrument>
      <midi-instrument id="P1-I36"><midi-channel>10</midi-channel><midi-unpitched>36</midi-unpitched></midi-instrument>
      <midi-instrument id="P1-I38"><midi-channel>10</midi-channel><midi-unpitched>38</midi-unpitched></midi-instrument>
      <midi-instrument id="P1-I42"><midi-channel>10</midi-channel><midi-unpitched>42</midi-unpitched></midi-instrument>
      <midi-instrument id="P1-I49"><midi-channel>10</midi-channel><midi-unpitched>49</midi-unpitched></midi-instrument>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><clef><sign>percussion</sign><line>2</line></clef></attributes>
      <note><unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched><duration>1</duration><instrument id="P1-I36"/><type>quarter</type></note>
      <note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>1</duration><instrument id="P1-I38"/><type>quarter</type></note>
      <note><unpitched><display-step>G</display-step><display-octave>5</display-octave></unpitched><duration>1</duration><instrument id="P1-I42"/><type>quarter</type><notehead>x</notehead></note>
      <note><unpitched><display-step>A</display-step><display-octave>5</display-octave></unpitched><duration>1</duration><instrument id="P1-I49"/><type>quarter</type><notehead>x</notehead></note>
    </measure>
  </part>
</score-partwise>`;

/** The parser returns plain JSON; the app hydrates it exactly like this. */
const parse = async (xml: string): Promise<Score> =>
  Score.fromJSON(await new MusicXMLParser().parse(xml)) as Score;

const notesOf = (score: Score) =>
  score.parts[0].staves[0].measures[0].voices[0].map((ns) => ns.notes[0]);

describe('percussion MusicXML round trip', () => {
  it('keeps the drum and the staff position as separate facts on import', async () => {
    const score = await parse(DRUM_XML);
    const notes = notesOf(score);

    // Which drum: the General MIDI percussion numbers from <midi-unpitched>.
    expect(notes.map((n) => n.unpitched)).toEqual([36, 38, 42, 49]);

    // Where it is drawn: the display step and octave, untouched. The importer
    // used to overwrite these with the drum number, which made every imported
    // kit render far below the staff.
    expect(notes.map((n) => n.pitch?.midiNumber)).toEqual([65, 72, 79, 81]);
  });

  it('writes drums back out as unpitched notes on the percussion channel', async () => {
    const score = await parse(DRUM_XML);
    const xml = MusicXMLExporter.export(score);

    expect(xml).toContain('<unpitched>');
    expect(xml).not.toMatch(/<note>\s*<pitch>/);
    expect(xml).toContain('<midi-channel>10</midi-channel>');
    [36, 38, 42, 49].forEach((gm) => {
      expect(xml).toContain(`<midi-unpitched>${gm}</midi-unpitched>`);
    });
  });

  it('survives a full export and reimport unchanged', async () => {
    const original = await parse(DRUM_XML);
    const reimported = await parse(MusicXMLExporter.export(original));

    expect(notesOf(reimported).map((n) => n.unpitched)).toEqual(
      notesOf(original).map((n) => n.unpitched),
    );
    expect(notesOf(reimported).map((n) => n.pitch?.midiNumber)).toEqual(
      notesOf(original).map((n) => n.pitch?.midiNumber),
    );
  });
});

describe('percussion playback', () => {
  // The whole point of keeping the drum and the position apart: an imported kit
  // has to play the drums it names. Reading these numbers as staff positions —
  // which is what happened before — turned the entire pattern into kick and hats.
  it('plays the drums an imported score names', async () => {
    const score = await parse(DRUM_XML);
    const { notes } = buildPerformance(score);

    expect(notes.map((n) => resolveDrumVoice(n.note))).toEqual([
      DrumVoice.Kick,
      DrumVoice.Snare,
      DrumVoice.HihatClosed,
      DrumVoice.Crash,
    ]);
  });

  it('sounds each hit once, on the beat', async () => {
    const score = await parse(DRUM_XML);
    const { notes } = buildPerformance(score, 0, false, 100);

    expect(notes).toHaveLength(4);
    notes.forEach((n) => expect(n.events).toHaveLength(1));
    // Quarter notes at 120bpm, give or take the humanizer (not applied here).
    expect(notes[3].startSec).toBeCloseTo(1.5, 2);
  });
});

describe('pitched percussion', () => {
  // Timpani and the mallet instruments are in the percussion family but are written at pitch.
  // Asking about the family instead of about pitch sent a xylophone melody out as drum hits.
  const malletScore = (preset: InstrumentPreset): Score =>
    new Score('Mallets', '', { fifths: 0 }, [
      new Part(
        'Mallets',
        [
          new Staff(Clef.Treble, [
            new Measure([
              [
                new NoteSet([new Note(Duration.Half, new Pitch(72, 0, 0, 5))]),
                new NoteSet([new Note(Duration.Half, new Pitch(76, 2, 0, 5))]),
              ],
            ]),
          ]),
        ],
        '',
        PRESET_INSTRUMENTS[preset],
      ),
    ]);

  it('exports a xylophone as pitches, not unpitched drums', () => {
    const xml = MusicXMLExporter.export(malletScore(InstrumentPreset.Xylophone));

    expect(xml).toContain('<pitch>');
    expect(xml).not.toContain('<unpitched>');
    expect(xml).not.toContain('<midi-channel>10</midi-channel>');
  });

  it('exports a single-line snare drum as unpitched', () => {
    const score = new Score('Snare', '', { fifths: 0 }, [
      new Part(
        'Snare Drum',
        [
          new Staff(
            Clef.Percussion,
            [new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(71, 6, 0, 4))])]])],
            1,
          ),
        ],
        '',
        PRESET_INSTRUMENTS[InstrumentPreset.SnareDrum],
      ).withPercussionMap(percussionMapFor({ sound: InstrumentPreset.SnareDrum })),
    ]);
    const xml = MusicXMLExporter.export(score);

    expect(xml).toContain('<unpitched>');
    expect(xml).toContain('<midi-unpitched>38</midi-unpitched>');
    expect(xml).toContain('<staff-lines>1</staff-lines>');
  });
});

describe('snare techniques', () => {
  const snareScore = (...notes: Note[]) =>
    new Score('Snare', '', { fifths: 0 }, [
      new Part(
        'Snare Drum',
        [new Staff(Clef.Percussion, [new Measure([notes.map((n) => new NoteSet([n]))])], 1)],
        '',
        PRESET_INSTRUMENTS[InstrumentPreset.SnareDrum],
      ).withPercussionMap(percussionMapFor({ sound: InstrumentPreset.SnareDrum })),
    ]);
  const hit = (d = Duration.Quarter) => new Note(d, new Pitch(71, 6, 0, 4));

  it('writes a buzz roll as an unmeasured tremolo and reads it back', async () => {
    const score = snareScore(
      hit(Duration.Half).withOrnament(Ornament.BuzzRoll),
      hit(Duration.Half),
    );
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<tremolo type="unmeasured">0</tremolo>');

    const back = await parse(xml);
    expect(back.parts[0].staves[0].measures[0].voices[0][0].notes[0].ornament).toBe(
      Ornament.BuzzRoll,
    );
  });

  it('plays a buzz roll as a roll, not one stroke', () => {
    const score = snareScore(
      hit(Duration.Half).withOrnament(Ornament.BuzzRoll),
      hit(Duration.Half),
    );
    const { notes } = buildPerformance(score, 0, false, 100);
    expect(notes[0].events.length).toBeGreaterThan(8);
    expect(notes[1].events).toHaveLength(1);
  });

  it('keeps a rimshot’s slashed head and its drum through MusicXML', async () => {
    const rim = hit().withNotehead(NoteheadShape.Slashed).withUnpitched(40);
    const xml = MusicXMLExporter.export(snareScore(rim, hit(), hit(), hit()));
    expect(xml).toContain('<notehead>slashed</notehead>');
    expect(xml).toContain('<midi-unpitched>40</midi-unpitched>');

    const back = (await parse(xml)).parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(back.notehead).toBe(NoteheadShape.Slashed);
    expect(back.unpitched).toBe(40);
  });

  it('plays a ghost note in parentheses softer than the hit beside it', () => {
    const ghost = hit().withNoteheadDisplay({ parenthesized: true });
    const { notes } = buildPerformance(snareScore(hit(), ghost, hit(), hit()), 0, false, 100);
    expect(notes[1].events[0].velocity).toBeLessThan(notes[0].events[0].velocity * 0.7);
  });
});
