import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { GuitarProParser } from '../../src/importers/GuitarProParser.js';
import { Clef } from '../../src/types/Clef.js';
import { Duration } from '../../src/types/Duration.js';

const dom = new JSDOM();
const parser = new GuitarProParser(new dom.window.DOMParser());

/**
 * A minimal but structurally faithful score.gpif: one guitar track in standard tuning with
 * a capo, two bars, and a beat carrying two notes plus one with techniques on it.
 */
const GPIF = `<?xml version="1.0" encoding="UTF-8"?>
<GPIF>
  <Score><Title>Test Song</Title><Artist>Nobody</Artist></Score>
  <MasterTrack>
    <Automations>
      <Automation><Type>Tempo</Type><Value>96 2</Value><Bar>0</Bar></Automation>
    </Automations>
  </MasterTrack>
  <Tracks>
    <Track id="0">
      <Name>Electric Guitar</Name><ShortName>E.Gtr.</ShortName>
      <Staves><Staff><Properties>
        <Property name="Tuning"><Pitches>40 45 50 55 59 64</Pitches></Property>
        <Property name="CapoFret"><Fret>2</Fret></Property>
      </Properties></Staff></Staves>
    </Track>
  </Tracks>
  <MasterBars>
    <MasterBar><Key><AccidentalCount>1</AccidentalCount></Key><Time>3/4</Time><Bars>0</Bars></MasterBar>
    <MasterBar><Key><AccidentalCount>1</AccidentalCount></Key><Time>3/4</Time><Bars>1</Bars></MasterBar>
  </MasterBars>
  <Bars>
    <Bar id="0"><Clef>G2</Clef><Voices>0 -1 -1 -1</Voices></Bar>
    <Bar id="1"><Clef>G2</Clef><Voices>1 -1 -1 -1</Voices></Bar>
  </Bars>
  <Voices>
    <Voice id="0"><Beats>0 1</Beats></Voice>
    <Voice id="1"><Beats>2</Beats></Voice>
  </Voices>
  <Beats>
    <Beat id="0"><Rhythm ref="0"/><Notes>0 1</Notes></Beat>
    <Beat id="1"><Rhythm ref="1"/><Notes>2</Notes></Beat>
    <Beat id="2"><Rhythm ref="0"/><Notes></Notes></Beat>
  </Beats>
  <Notes>
    <Note id="0">
      <Properties>
        <Property name="String"><String>0</String></Property>
        <Property name="Fret"><Fret>3</Fret></Property>
      </Properties>
    </Note>
    <Note id="1">
      <Properties>
        <Property name="String"><String>5</String></Property>
        <Property name="Fret"><Fret>0</Fret></Property>
      </Properties>
    </Note>
    <Note id="2">
      <Properties>
        <Property name="String"><String>2</String></Property>
        <Property name="Fret"><Fret>7</Fret></Property>
        <Property name="PalmMuted"><Enable/></Property>
        <Property name="Tapped"><Enable/></Property>
        <Property name="HarmonicType"><HType>Natural</HType></Property>
      </Properties>
      <Tie origin="true" destination="false"/>
    </Note>
  </Notes>
  <Rhythms>
    <Rhythm id="0"><NoteValue>Quarter</NoteValue></Rhythm>
    <Rhythm id="1"><NoteValue>Eighth</NoteValue><AugmentationDot count="1"/></Rhythm>
  </Rhythms>
</GPIF>`;

describe('GuitarProParser', () => {
  const score = parser.parse(GPIF);
  const staff = score.parts[0].staves[0];

  it('reads the score metadata', () => {
    expect(score.title).toBe('Test Song');
    expect(score.composer).toBe('Nobody');
    expect(score.bpm).toBe(96);
    expect(score.keySignature.fifths).toBe(1);
  });

  it('reads the track as a tablature staff', () => {
    expect(score.parts).toHaveLength(1);
    expect(score.parts[0].name).toBe('Electric Guitar');
    expect(staff.clef).toBe(Clef.Tab);
    expect(staff.lineCount).toBe(6);
    expect(staff.capo).toBe(2);
  });

  it('stores the tuning highest string first', () => {
    // Guitar Pro lists <Pitches> low to high; ScoreLabs stores string 1 (high E) first.
    expect(staff.tuning?.map((t) => t.midiNumber)).toEqual([64, 59, 55, 50, 45, 40]);
  });

  it('flips string numbering, which runs the opposite way in Guitar Pro', () => {
    const chord = staff.measures[0].voices[0][0].notes;
    // GP string 0 is the lowest string, which is our string 6.
    expect(chord[0].string).toBe(6);
    expect(chord[0].fret).toBe(3);
    // GP string 5 is the highest, our string 1.
    expect(chord[1].string).toBe(1);
    expect(chord[1].fret).toBe(0);
  });

  it('reads note values, dots and rests', () => {
    const voice = staff.measures[0].voices[0];
    expect(voice[0].notes[0].duration).toBe(Duration.Quarter);
    expect(voice[1].notes[0].duration).toBe(Duration.Eighth);
    expect(voice[1].notes[0].dotCount).toBe(1);
    // A beat with no notes is a rest.
    expect(staff.measures[1].voices[0][0].notes[0].isRest).toBe(true);
  });

  it('reads the techniques on a note', () => {
    const note = staff.measures[0].voices[0][1].notes[0];
    expect(note.palmMute).toBe('single');
    expect(note.tapping).toBe(true);
    expect(note.harmonic?.type).toBe('natural');
    expect(note.tieSpans?.[0].placement).toBe('start');
  });

  it('reads one measure per master bar, with its time signature', () => {
    expect(staff.measures).toHaveLength(2);
    expect(score.measureMetadata?.[0].timeSignature).toEqual({ beats: 3, beatType: 4 });
  });

  it('recognises the file extension', () => {
    expect(GuitarProParser.isGuitarProFile('song.gp')).toBe(true);
    expect(GuitarProParser.isGuitarProFile('song.gp5')).toBe(false);
    expect(GuitarProParser.isGuitarProFile('song.musicxml')).toBe(false);
  });

  it('refuses external entity declarations', () => {
    expect(() =>
      parser.parse('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><GPIF/>'),
    ).toThrow(/External entity/);
  });
});
