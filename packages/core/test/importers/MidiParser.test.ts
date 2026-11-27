import { describe, expect, it } from 'vitest';

import { MidiParser } from '../../src/importers/MidiParser.js';

describe('MidiParser', () => {
  it('throws error for invalid MIDI header', () => {
    const invalidBuffer = new Uint8Array([0, 1, 2, 3]);
    expect(() => MidiParser.parse(invalidBuffer)).toThrow(/Invalid MIDI file/);
  });

  it('parses a minimal MIDI file format 0 with tempo, key, time signature and notes', () => {
    // Construct a binary Standard MIDI File (SMF format 0, 1 track, 480 ticks/quarter)
    // Header Chunk: MThd, length=6, format=0, numTracks=1, division=480 (0x01E0)
    const header = [
      0x4d,
      0x54,
      0x68,
      0x64, // 'MThd'
      0x00,
      0x00,
      0x00,
      0x06, // length 6
      0x00,
      0x00, // format 0
      0x00,
      0x01, // 1 track
      0x01,
      0xe0, // 480 ticks / quarter
    ];

    // Track Chunk:
    // delta=0: TimeSig 4/4 (FF 58 04 04 02 18 08)
    // delta=0: Set Tempo 120bpm -> 500000us (FF 51 03 07 A1 20)
    // delta=0: KeySig C maj (FF 59 02 00 00)
    // delta=0: Track Name "Piano Solo" (FF 03 0A 'Piano Solo')
    // delta=0: NoteOn ch0 C4(60) vel=64 (90 3C 40)
    // delta=480 (1 quarter): NoteOff ch0 C4 vel=0 (80 3C 00)
    // delta=0: NoteOn ch0 E4(64) vel=64 (90 40 40)
    // delta=480: NoteOff ch0 E4 vel=0 (80 40 00)
    // delta=0: End of track (FF 2F 00)
    const trackEvents = [
      // Time signature 4/4 (2^2 = 4)
      0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08,
      // Tempo 120 bpm (500,000 us = 0x07A120)
      0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
      // Key Sig: 0 fifths, major
      0x00, 0xff, 0x59, 0x02, 0x00, 0x00,
      // Track Name: "Piano Solo"
      0x00, 0xff, 0x03, 0x0a, 0x50, 0x69, 0x61, 0x6e, 0x6f, 0x20, 0x53, 0x6f, 0x6c, 0x6f,
      // Note On: C4
      0x00, 0x90, 0x3c, 0x40,
      // Delta 480 (0x83 0x60 in varint): Note Off C4
      0x83, 0x60, 0x80, 0x3c, 0x00,
      // Note On: E4
      0x00, 0x90, 0x40, 0x40,
      // Delta 480: Note Off E4
      0x83, 0x60, 0x80, 0x40, 0x00,
      // End of Track
      0x00, 0xff, 0x2f, 0x00,
    ];

    const trackHeader = [
      0x4d,
      0x54,
      0x72,
      0x6b, // 'MTrk'
      (trackEvents.length >> 24) & 0xff,
      (trackEvents.length >> 16) & 0xff,
      (trackEvents.length >> 8) & 0xff,
      trackEvents.length & 0xff,
    ];

    const midiBytes = new Uint8Array([...header, ...trackHeader, ...trackEvents]);
    const score = MidiParser.parse(midiBytes);

    expect(score.title).toBe('Piano Solo');
    expect(score.bpm).toBe(120);
    expect(score.timeSignature).toEqual({ beats: 4, beatType: 4 });
    expect(score.keySignature).toEqual({ fifths: 0 });
    expect(score.parts.length).toBe(1);
    expect(score.parts[0].name).toBe('Piano Solo');
    expect(score.parts[0].staves[0].measures.length).toBeGreaterThanOrEqual(1);

    // Verify notes inside first measure
    const measure1 = score.parts[0].staves[0].measures[0];
    expect(measure1.voices?.[0]).toBeDefined();
    const notesInVoice = measure1.voices![0].filter((ns) => !ns.notes[0].isRest);
    expect(notesInVoice.length).toBe(2);
    expect(notesInVoice[0].notes[0].pitch?.midiNumber).toBe(60);
    expect(notesInVoice[1].notes[0].pitch?.midiNumber).toBe(64);
  });
});
