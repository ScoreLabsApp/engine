import {
  Clef,
  DEFAULT_MIXER_CHANNEL,
  Duration,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
  mixerChannel,
  withMixerChannel,
} from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
global.Element = dom.window.Element as unknown as typeof Element;
global.Document = dom.window.Document as unknown as typeof Document;
global.Node = dom.window.Node as unknown as typeof Node;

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

function makeDuet(): Score {
  return new Score('Duet', 'C', { fifths: 0 }, [
    makePart('Flute', 'flute'),
    makePart('Cello', 'cello'),
  ]);
}

/** The `<midi-instrument>` block for the nth score-part. */
function midiInstrument(xml: string, index: number): string {
  const blocks = xml.match(/<midi-instrument[\s\S]*?<\/midi-instrument>/g) ?? [];
  return blocks[index] ?? '';
}

describe('MusicXML export of the mixer', () => {
  it('writes nothing for a score nobody has mixed', () => {
    const xml = MusicXMLExporter.export(makeDuet());

    expect(xml).not.toContain('<volume>');
    expect(xml).not.toContain('<pan>');
  });

  it('writes a fader as a volume percentage on that part alone', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { volume: 60 }),
    ) as Score;
    const xml = MusicXMLExporter.export(mixed);

    expect(midiInstrument(xml, 0)).toContain('<volume>60</volume>');
    expect(midiInstrument(xml, 1)).not.toContain('<volume>');
  });

  it('exports a fader pushed past unity as unity, the loudest MusicXML can say', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { volume: 180 }),
    ) as Score;

    // Clamped to 100, which is MusicXML's default, so there is nothing left to write.
    expect(midiInstrument(MusicXMLExporter.export(mixed), 0)).not.toContain('<volume>');
  });

  it('exports a muted part at silence, since MusicXML has no mute', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { muted: true }),
    ) as Score;

    expect(midiInstrument(MusicXMLExporter.export(mixed), 0)).toContain('<volume>0</volume>');
  });

  it('writes pan in degrees, hard left being -90', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { pan: -100 }),
    ) as Score;

    expect(midiInstrument(MusicXMLExporter.export(mixed), 0)).toContain('<pan>-90</pan>');
  });

  it('keeps the mix with its part after a reorder', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[1].id, { volume: 30 }),
    ) as Score;
    const reordered = mixed.withParts([mixed.parts[1], mixed.parts[0]]) as Score;

    expect(midiInstrument(MusicXMLExporter.export(reordered), 0)).toContain('<volume>30</volume>');
  });
});

/** Export, re-import, and read the mix back off the part in the same position. */
function roundTrip(score: Score, partIndex: number) {
  const reloaded = Score.fromJSON(new MusicXMLParser().parse(MusicXMLExporter.export(score)));
  return mixerChannel(reloaded.mixer, reloaded.parts[partIndex].id);
}

describe('MusicXML round trip of the mixer', () => {
  it('brings a fader and a pan back unchanged', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { volume: 60, pan: -100 }),
    ) as Score;

    expect(roundTrip(mixed, 0)).toEqual({ ...DEFAULT_MIXER_CHANNEL, volume: 60, pan: -100 });
  });

  it('brings a mute back as a mute rather than a fader on the floor', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[1].id, { muted: true }),
    ) as Score;
    const channel = roundTrip(mixed, 1);

    expect(channel.muted).toBe(true);
    expect(channel.volume).toBe(DEFAULT_MIXER_CHANNEL.volume);
  });

  it('leaves the parts that were not mixed alone', () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { volume: 40 }),
    ) as Score;

    expect(roundTrip(mixed, 1)).toEqual(DEFAULT_MIXER_CHANNEL);
  });

  it('writes no mixer at all for a score nobody has mixed', () => {
    const reloaded = Score.fromJSON(
      new MusicXMLParser().parse(MusicXMLExporter.export(makeDuet())),
    );

    expect(reloaded.toJSON().mixer).toBeUndefined();
  });

  it('folds a pan from behind the listener onto the nearest side', () => {
    const xml = MusicXMLExporter.export(makeDuet()).replace(
      '</midi-instrument>',
      '<pan>170</pan></midi-instrument>',
    );
    const reloaded = Score.fromJSON(new MusicXMLParser().parse(xml));

    expect(mixerChannel(reloaded.mixer, reloaded.parts[0].id).pan).toBe(100);
  });
});
