import { describe, expect, it } from 'vitest';

import { chordSheetToScore } from '../../src/importers/chordSheetToScore.js';
import { Clef } from '../../src/types/Clef.js';
import { Duration } from '../../src/types/Duration.js';

// Placeholder words stand in for lyrics throughout: what these tests are about is where a
// chord and a syllable line up, not which song it is.
const SHEET = ['Am          C', 'aaa bbb ccc ddd eee fff'].join('\n');

describe('tab layout', () => {
  it('writes a tablature staff', () => {
    const score = chordSheetToScore(SHEET, { layout: 'tab' });
    const staff = score.parts[0].staves[0];

    expect(staff.clef).toBe(Clef.Tab);
    expect(staff.isTab).toBe(true);
    expect(staff.lineCount).toBe(6);
  });

  it('gives every note a string, a fret and the pitch that follows from them', () => {
    const score = chordSheetToScore(SHEET, { layout: 'tab', strum: 'whole' });
    const notes = score.parts[0].staves[0].measures[0].notes[0].notes;

    expect(notes.length).toBeGreaterThan(2);
    for (const note of notes) {
      expect(note.string).toBeGreaterThan(0);
      expect(note.fret).toBeGreaterThanOrEqual(0);
      expect(note.pitch).toBeDefined();
    }
  });

  it('plays an Am as the shape a guitarist actually fingers', () => {
    const score = chordSheetToScore('Am\naaa', { layout: 'tab', strum: 'whole' });
    const notes = score.parts[0].staves[0].measures[0].notes[0].notes;
    const shape = notes.map((n) => `${n.string}:${n.fret}`).sort();

    expect(shape).toEqual(['1:0', '2:1', '3:2', '4:2', '5:0']);
  });

  it('fills a 4/4 bar with the chosen strum', () => {
    const quarters = chordSheetToScore(SHEET, { layout: 'tab', strum: 'quarters' });
    expect(quarters.parts[0].staves[0].measures[0].notes).toHaveLength(4);
    expect(quarters.parts[0].staves[0].measures[0].notes[0].duration).toBe(Duration.Quarter);

    const eighths = chordSheetToScore(SHEET, { layout: 'tab', strum: 'downUp8' });
    expect(eighths.parts[0].staves[0].measures[0].notes).toHaveLength(8);

    const whole = chordSheetToScore(SHEET, { layout: 'tab', strum: 'whole' });
    expect(whole.parts[0].staves[0].measures[0].notes).toHaveLength(1);
    expect(whole.parts[0].staves[0].measures[0].notes[0].duration).toBe(Duration.Whole);
  });

  it('rolls an arpeggio out one string at a time, lowest first', () => {
    const score = chordSheetToScore('Am\naaa', { layout: 'tab', strum: 'arpeggio' });
    const sets = score.parts[0].staves[0].measures[0].notes;

    expect(sets.every((set) => set.notes.length === 1)).toBe(true);
    expect(sets[0].notes[0].string).toBe(5); // Am is muted on the low E
    expect(sets[1].notes[0].string).toBe(4);
  });

  it('honours a time signature other than 4/4', () => {
    const score = chordSheetToScore(SHEET, {
      layout: 'tab',
      strum: 'quarters',
      timeSignature: { beats: 3, beatType: 4 },
    });

    expect(score.parts[0].staves[0].measures[0].notes).toHaveLength(3);
    expect(score.measureMetadata[0].timeSignature).toEqual({ beats: 3, beatType: 4 });
  });

  it('puts one chord in each bar by default', () => {
    const score = chordSheetToScore(SHEET, { layout: 'tab' });
    expect(score.parts[0].staves[0].measures).toHaveLength(2);
  });

  it('packs two chords into a bar when a line is crowded with them', () => {
    const crowded = ['Am   C   G   F   Am   C', 'aaa bbb ccc ddd eee fff'].join('\n');
    const score = chordSheetToScore(crowded, { layout: 'tab', strum: 'quarters' });

    expect(score.parts[0].staves[0].measures).toHaveLength(3);
    // Two chords sharing a bar means two quarters each: the strum keeps its own speed,
    // the chord change comes twice as often.
    const bar = score.parts[0].staves[0].measures[0].notes;
    expect(bar).toHaveLength(4);
    expect(bar.every((set) => set.duration === Duration.Quarter)).toBe(true);
    expect(bar.map((set) => set.notes[0].chord)).toEqual(['Am', undefined, 'C', undefined]);
  });

  it('lets the caller fix the number of chords per bar', () => {
    const crowded = ['Am   C   G   F', 'aaa bbb ccc ddd'].join('\n');
    const score = chordSheetToScore(crowded, { layout: 'tab', chordsPerBar: 4 });
    expect(score.parts[0].staves[0].measures).toHaveLength(1);
  });
});

describe('lyrics on a tab', () => {
  it('spreads a chord’s words across its strums', () => {
    const score = chordSheetToScore(SHEET, { layout: 'tab', strum: 'quarters' });
    const words = score.parts[0].staves[0].measures[0].notes.map((set) => set.notes[0].lyric?.text);

    expect(words).toEqual(['aaa', 'bbb', 'ccc', undefined]);
  });

  it('keeps everything that will not fit on the last strum', () => {
    const score = chordSheetToScore(['Am', 'aaa bbb ccc ddd eee'].join('\n'), {
      layout: 'tab',
      strum: 'quarters',
    });
    const words = score.parts[0].staves[0].measures[0].notes.map((set) => set.notes[0].lyric?.text);

    expect(words).toEqual(['aaa', 'bbb', 'ccc', 'ddd eee']);
  });

  it('can leave the whole phrase on the first strum instead', () => {
    const score = chordSheetToScore(SHEET, {
      layout: 'tab',
      strum: 'quarters',
      lyricFit: 'firstEvent',
    });
    const words = score.parts[0].staves[0].measures[0].notes.map((set) => set.notes[0].lyric?.text);

    expect(words).toEqual(['aaa bbb ccc', undefined, undefined, undefined]);
  });

  it('holds the last chord under a lyric line that has none of its own', () => {
    const sheet = ['Am', 'aaa bbb', 'ccc ddd'].join('\n');
    const score = chordSheetToScore(sheet, { layout: 'tab', strum: 'whole' });
    const measures = score.parts[0].staves[0].measures;

    expect(measures).toHaveLength(2);
    expect(measures[1].notes[0].notes.length).toBeGreaterThan(1);
    expect(measures[1].notes[0].notes[0].lyric?.text).toBe('ccc ddd');
  });

  it('names the chord once per bar, not once per strum', () => {
    const score = chordSheetToScore(SHEET, { layout: 'tab', strum: 'quarters' });
    const chords = score.parts[0].staves[0].measures[0].notes.map((set) => set.notes[0].chord);

    expect(chords).toEqual(['Am', undefined, undefined, undefined]);
  });
});

describe('notation and tab together', () => {
  it('builds a pitched staff with a tab mirror below it', () => {
    const score = chordSheetToScore(SHEET, { layout: 'both' });
    const [pitched, tab] = score.parts[0].staves;

    expect(pitched.clef).toBe(Clef.Treble);
    expect(tab.clef).toBe(Clef.Tab);
    expect(tab.mirror).toBe(pitched.id);
    // The mirror is filled in from its source, so both read as normal staves.
    expect(tab.measures).toHaveLength(pitched.measures.length);
  });
});

describe('structure carried over from the sheet', () => {
  it('marks each section and breaks the system there', () => {
    const sheet = ['[Verse 1]', 'Am', 'aaa', '', '[Chorus]', 'C', 'bbb'].join('\n');
    const score = chordSheetToScore(sheet, { layout: 'tab' });

    expect(score.measureMetadata[0].rehearsalMark).toBe('Verse 1');
    expect(score.measureMetadata[1].rehearsalMark).toBe('Chorus');
    expect(score.measureMetadata[1].systemBreak).toBe(true);
  });

  it('shows a capo mentioned in prose without transposing anything', () => {
    const sheet = ['CONSELL: posa la celleta al 3er trast.', 'Am', 'aaa'].join('\n');
    const score = chordSheetToScore(sheet, { layout: 'tab', strum: 'whole' });

    expect(score.measureMetadata[0].systemText).toBe('Capo 3');
    expect(score.parts[0].staves[0].capo).toBeUndefined();
    // The advice is not something anybody sang.
    const lyrics = score.parts[0].staves[0].measures.flatMap((m) =>
      m.notes.flatMap((set) => set.notes.map((n) => n.lyric?.text)),
    );
    expect(lyrics.join(' ')).not.toContain('celleta');
  });

  it('imports a sheet written in solfege', () => {
    const sheet = ['SOLm        RE#', 'aaa bbb ccc ddd'].join('\n');
    const score = chordSheetToScore(sheet, { layout: 'tab', strum: 'whole' });
    const chords = score.parts[0].staves[0].measures.map((m) => m.notes[0].notes[0].chord);

    expect(chords).toEqual(['Gm', 'D#']);
  });

  it('still makes the chord chart it always made', () => {
    const score = chordSheetToScore(SHEET);
    expect(score.layoutConfig.scoreType).toBe('chordChart');
    expect(score.parts[0].staves[0].clef).toBe(Clef.Treble);
    expect(score.parts[0].staves[0].measures[0].notes[0].notes[0].duration).toBe(Duration.Whole);
  });
});
