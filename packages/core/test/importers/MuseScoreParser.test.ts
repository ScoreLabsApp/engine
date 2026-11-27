import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';

import { MuseScoreParser } from '../../src/importers/MuseScoreParser.js';

describe('MuseScoreParser', () => {
  const parser = new MuseScoreParser(new DOMParser());

  it('throws error for invalid XML', async () => {
    await expect(parser.parse('not xml')).rejects.toThrow(/No '<' found in content/);
  });

  it('parses a basic MuseScore MSCX XML score', async () => {
    const mscx = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="3.02">
  <Score>
    <metaTag name="workTitle">Ode to Joy</metaTag>
    <metaTag name="composer">L. v. Beethoven</metaTag>
    <Part>
      <Staff id="1">
        <StaffType group="pitched">
          <name>stdNormal</name>
        </StaffType>
      </Staff>
      <trackName>Flute</trackName>
    </Part>
    <Staff id="1">
      <Measure>
        <TimeSig>
          <sigN>4</sigN>
          <sigD>4</sigD>
        </TimeSig>
        <KeySig>
          <accidental>0</accidental>
        </KeySig>
        <Clef>
          <concertClefType>G</concertClefType>
        </Clef>
        <Tempo>
          <tempo>2</tempo>
          <text>120</text>
        </Tempo>
        <voice>
          <Chord>
            <durationType>quarter</durationType>
            <Note>
              <pitch>64</pitch>
              <tpc>18</tpc>
            </Note>
          </Chord>
          <Chord>
            <durationType>quarter</durationType>
            <Note>
              <pitch>64</pitch>
              <tpc>18</tpc>
            </Note>
          </Chord>
          <Chord>
            <durationType>quarter</durationType>
            <Note>
              <pitch>65</pitch>
              <tpc>13</tpc>
            </Note>
          </Chord>
          <Chord>
            <durationType>quarter</durationType>
            <Note>
              <pitch>67</pitch>
              <tpc>15</tpc>
            </Note>
          </Chord>
        </voice>
      </Measure>
    </Staff>
  </Score>
</museScore>`;

    const score = await parser.parse(mscx);

    expect(score.title).toBe('Ode to Joy');
    expect(score.composer).toBe('L. v. Beethoven');
    expect(score.bpm).toBe(120);
    expect(score.timeSignature).toEqual({ beats: 4, beatType: 4 });
    expect(score.keySignature).toEqual({ fifths: 0 });
    expect(score.parts.length).toBe(1);
    expect(score.parts[0].name).toBe('Flute');
    expect(score.parts[0].staves[0].measures.length).toBe(1);

    const voice = score.parts[0].staves[0].measures[0].voices?.[0];
    expect(voice).toBeDefined();
    expect(voice?.length).toBe(4);
    expect(voice?.[0].notes[0].pitch?.midiNumber).toBe(64);
    expect(voice?.[1].notes[0].pitch?.midiNumber).toBe(64);
    expect(voice?.[2].notes[0].pitch?.midiNumber).toBe(65);
    expect(voice?.[3].notes[0].pitch?.midiNumber).toBe(67);
  });

  it('reads concertPitch flag and converts sounding pitch to written pitch for transposing instruments', async () => {
    // Bb Trumpet: transposition is -2 semitones.
    // Sounding pitch 58 (Bb3) should convert to written pitch 60 (C4).
    const mscxTransposed = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="3.02">
  <Score>
    <concertPitch>0</concertPitch>
    <Part>
      <Staff id="1"/>
      <trackName>Bb Trumpet</trackName>
    </Part>
    <Staff id="1">
      <Measure>
        <TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>
        <KeySig><accidental>0</accidental></KeySig>
        <Clef><concertClefType>G</concertClefType></Clef>
        <voice>
          <Chord>
            <durationType>quarter</durationType>
            <Note>
              <pitch>58</pitch>
              <tpc>12</tpc>
            </Note>
          </Chord>
        </voice>
      </Measure>
    </Staff>
  </Score>
</museScore>`;

    const score = await parser.parse(mscxTransposed);
    expect(score.isConcertPitch).toBe(false);
    expect(score.parts[0].instrument?.transposition).toBe(-2);
    // Sounding 58 converted to written 60
    const note = score.parts[0].staves[0].measures[0].voices?.[0]?.[0]?.notes[0];
    expect(note?.pitch?.midiNumber).toBe(60);
    // Key signature in C major (0) transposed by -(-2) = +2 becomes D major (2 fifths)
    expect(score.parts[0].staves[0].measures[0].keySignature?.fifths).toBe(2);
  });

  it('reads concertPitch 1 flag and sets isConcertPitch to true', async () => {
    const mscxConcert = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="3.02">
  <Score>
    <concertPitch>1</concertPitch>
    <Part>
      <Staff id="1"/>
      <trackName>Bb Trumpet</trackName>
    </Part>
    <Staff id="1">
      <Measure>
        <TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>
        <KeySig><accidental>0</accidental></KeySig>
        <Clef><concertClefType>G</concertClefType></Clef>
        <voice>
          <Chord>
            <durationType>quarter</durationType>
            <Note>
              <pitch>58</pitch>
              <tpc>12</tpc>
            </Note>
          </Chord>
        </voice>
      </Measure>
    </Staff>
  </Score>
</museScore>`;

    const score = await parser.parse(mscxConcert);
    expect(score.isConcertPitch).toBe(true);
    expect(score.parts[0].instrument?.transposition).toBe(-2);
    const note = score.parts[0].staves[0].measures[0].voices?.[0]?.[0]?.notes[0];
    expect(note?.pitch?.midiNumber).toBe(60);
  });
});
