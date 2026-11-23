import { isUnpitchedInstrument, mixerChannel, resolveUnpitched } from '@scorelabs/core';

import { effectiveMidiNumber } from '../../audio/performance/expressive';
import { computeVoicePlaybackDurations } from '../../audio/performance/spans';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';

export interface MidiExportNote {
  pitch: number;
  isDrum?: boolean;
  instrument: number;
  program: number;
  quantizedStartStep: number;
  quantizedEndStep: number;
}

export interface MidiExportControlChange {
  time: number;
  controlNumber: number;
  /** Normalized 0–1 (multiplied by 127 when serialized to MIDI). */
  controlValue: number;
  instrument: number;
  program: number;
  isDrum?: boolean;
}

export interface MidiExportPitchBend {
  time: number;
  /** Signed 14-bit bend in -8192..8191 (0 = center). */
  bend: number;
  instrument: number;
  program: number;
}

export interface MidiExportSequence {
  qpm: number;
  stepsPerQuarter: number;
  timeSignature: { beats: number; beatType: number };
  partNames: Map<number, string>;
  notes: MidiExportNote[];
  controlChanges: MidiExportControlChange[];
  pitchBends: MidiExportPitchBend[];
}

const STEPS_PER_QUARTER = 24;
const TICKS_PER_QUARTER = 480;
const TICKS_PER_STEP = TICKS_PER_QUARTER / STEPS_PER_QUARTER; // 20
const DEFAULT_VELOCITY = 80;

interface TrackEvent {
  tick: number;
  order: number;
  bytes: number[];
}

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>>= 7;

  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }

  return bytes.reverse();
}

function uint16BE(v: number): number[] {
  return [(v >> 8) & 0xff, v & 0xff];
}

function uint32BE(v: number): number[] {
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
}

function encodeTrackChunk(events: TrackEvent[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const body: number[] = [];
  let prevTick = 0;

  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    body.push(...encodeVlq(delta), ...ev.bytes);
  }

  // End-of-track meta event
  body.push(0x00, 0xff, 0x2f, 0x00);

  return [
    0x4d,
    0x54,
    0x72,
    0x6b, // "MTrk"
    ...uint32BE(body.length),
    ...body,
  ];
}

function encodeAscii(str: string): number[] {
  const bytes: number[] = [];

  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes.push(code < 128 ? code : 0x3f);
  }

  return bytes;
}

/**
 * Pure-TypeScript Standard MIDI File (SMF Type 1) exporter.
 * Zero runtime dependencies (replaces @magenta/music's 2.5 MB bundle for MIDI export).
 */
export class MIDIExporter {
  public static buildSequence(score: Score): MidiExportSequence {
    const qpm = score.bpm || 120;
    const measureCount = score.getMeasureCount();
    const partNames = new Map<number, string>();
    const notes: MidiExportNote[] = [];
    const controlChanges: MidiExportControlChange[] = [];
    const pitchBends: MidiExportPitchBend[] = [];

    score.parts.forEach((part, pIdx: number) => {
      const isDrumPart = isUnpitchedInstrument(part.instrument);
      const mix = mixerChannel(score.mixer, part.id);

      // A muted part is left out of the file rather than written silently: an exported
      // MIDI is a deliverable, and a track at volume zero is a trap for whoever opens it.
      if (mix.muted) return;

      partNames.set(pIdx, part.name || `Part ${pIdx + 1}`);

      const program = isDrumPart
        ? 0
        : (part.instrument?.midiProgram ??
          this.getProgramForInstrument(part.instrument?.name || ''));

      this.pushMix(controlChanges, mix, pIdx, program, isDrumPart);

      const transposition = isDrumPart ? 0 : part.instrument?.transposition || 0;

      part.staves.forEach((staff) => {
        if (staff.mirror) return;

        let currentMeasureStartStep = 0;

        for (let mIdx = 0; mIdx < measureCount; mIdx++) {
          const m = staff.measures[mIdx];
          if (!m) continue;

          const beats =
            score.measureMetadata[mIdx]?.timeSignature?.beats || score.timeSignature.beats;
          const beatType =
            score.measureMetadata[mIdx]?.timeSignature?.beatType || score.timeSignature.beatType;
          const measureSteps = Math.round(beats * (4 / beatType) * STEPS_PER_QUARTER);

          const allVoices: NoteSet[][] = [...m.voices, ...(m.divisiVoices ?? [])];

          for (const voice of allVoices) {
            const effectiveDurations = computeVoicePlaybackDurations(voice);
            let quarterOffset = 0;

            voice.forEach((noteSet: NoteSet, nsIdx: number) => {
              const durVal = effectiveDurations[nsIdx] ?? noteSet.getDurationValue();
              const startStep = Math.round(
                currentMeasureStartStep + quarterOffset * STEPS_PER_QUARTER,
              );
              const endStep = Math.max(
                startStep + 1,
                Math.round(currentMeasureStartStep + (quarterOffset + durVal) * STEPS_PER_QUARTER),
              );
              const startTimeSec = (startStep / STEPS_PER_QUARTER) * (60 / qpm);
              const endTimeSec = (endStep / STEPS_PER_QUARTER) * (60 / qpm);

              noteSet.notes.forEach((note: Note) => {
                if (!note.isRest && note.pitch) {
                  const effMidi = effectiveMidiNumber(note) + transposition;
                  const baseMidi = isDrumPart
                    ? resolveUnpitched(note, part.percussionMap)
                    : note.pitch.alter < 0
                      ? Math.ceil(effMidi)
                      : Math.floor(effMidi);

                  // A drum's MIDI number is which drum it is, not where it is drawn,
                  // and it belongs on the percussion channel. Sending the staff
                  // position instead turns a kit into an atonal melody.
                  notes.push({
                    pitch: Math.max(0, Math.min(127, baseMidi)),
                    isDrum: isDrumPart || undefined,
                    instrument: pIdx,
                    program,
                    quantizedStartStep: startStep,
                    quantizedEndStep: endStep,
                  });

                  if (!isDrumPart) {
                    const microSemitones = effMidi - baseMidi;

                    if (Math.abs(microSemitones) > 1e-3) {
                      // Standard ±2 semitone pitch-bend range: 4096 units per semitone
                      const bendVal = Math.max(
                        -8192,
                        Math.min(8191, Math.round(microSemitones * 4096)),
                      );
                      pitchBends.push({
                        time: startTimeSec,
                        bend: bendVal,
                        instrument: pIdx,
                        program,
                      });
                      pitchBends.push({ time: endTimeSec, bend: 0, instrument: pIdx, program });
                    } else if (note.whammyBar) {
                      const spanSec = Math.max(0.02, endTimeSec - startTimeSec);

                      if (note.whammyBar === 'dive') {
                        pitchBends.push({ time: startTimeSec, bend: 0, instrument: pIdx, program });
                        pitchBends.push({
                          time: startTimeSec + spanSec * 0.5,
                          bend: -4096,
                          instrument: pIdx,
                          program,
                        });
                        pitchBends.push({
                          time: startTimeSec + spanSec * 0.9,
                          bend: -8192,
                          instrument: pIdx,
                          program,
                        });
                        pitchBends.push({ time: endTimeSec, bend: 0, instrument: pIdx, program });
                      } else if (note.whammyBar === 'scoop') {
                        pitchBends.push({
                          time: startTimeSec,
                          bend: -4096,
                          instrument: pIdx,
                          program,
                        });
                        pitchBends.push({
                          time: startTimeSec + spanSec * 0.4,
                          bend: 0,
                          instrument: pIdx,
                          program,
                        });
                      } else if (note.whammyBar === 'dip') {
                        pitchBends.push({ time: startTimeSec, bend: 0, instrument: pIdx, program });
                        pitchBends.push({
                          time: startTimeSec + spanSec * 0.25,
                          bend: -4096,
                          instrument: pIdx,
                          program,
                        });
                        pitchBends.push({
                          time: startTimeSec + spanSec * 0.5,
                          bend: 0,
                          instrument: pIdx,
                          program,
                        });
                      }
                    }
                  }
                }
              });

              quarterOffset += durVal;
            });
          }

          currentMeasureStartStep += measureSteps;
        }
      });
    });

    return {
      qpm,
      stepsPerQuarter: STEPS_PER_QUARTER,
      timeSignature: {
        beats: score.timeSignature.beats || 4,
        beatType: score.timeSignature.beatType || 4,
      },
      partNames,
      notes,
      controlChanges,
      pitchBends,
    };
  }

  public static async export(score: Score): Promise<Uint8Array> {
    return this.encodeSequence(this.buildSequence(score));
  }

  public static encodeSequence(seq: MidiExportSequence): Uint8Array {
    const secToTick = (sec: number) =>
      Math.max(0, Math.round((sec * seq.qpm * TICKS_PER_QUARTER) / 60));

    // Track 0: tempo & time signature conductor track
    const usPerQuarter = Math.max(1, Math.round(60_000_000 / seq.qpm));
    const beatTypePow = Math.max(0, Math.round(Math.log2(seq.timeSignature.beatType || 4)));
    const conductorTrack = encodeTrackChunk([
      {
        tick: 0,
        order: 0,
        bytes: [
          0xff,
          0x51,
          0x03,
          (usPerQuarter >> 16) & 0xff,
          (usPerQuarter >> 8) & 0xff,
          usPerQuarter & 0xff,
        ],
      },
      {
        tick: 0,
        order: 1,
        bytes: [0xff, 0x58, 0x04, seq.timeSignature.beats & 0xff, beatTypePow & 0xff, 24, 8],
      },
    ]);

    // Group events by part index
    const partIndices = new Set<number>();
    for (const n of seq.notes) partIndices.add(n.instrument);
    for (const cc of seq.controlChanges) partIndices.add(cc.instrument);
    for (const pb of seq.pitchBends) partIndices.add(pb.instrument);

    const sortedParts = [...partIndices].sort((a, b) => a - b);
    const tracks: number[][] = [conductorTrack];
    let nextMelodicChannel = 0;

    for (const pIdx of sortedParts) {
      const partNotes = seq.notes.filter((n) => n.instrument === pIdx);
      const partCCs = seq.controlChanges.filter((c) => c.instrument === pIdx);
      const partBends = seq.pitchBends.filter((b) => b.instrument === pIdx);
      const isDrum = partNotes.some((n) => n.isDrum) || partCCs.some((c) => c.isDrum);

      let channel: number;

      if (isDrum) {
        channel = 9; // GM percussion channel 10 (0-indexed 9)
      } else {
        if (nextMelodicChannel === 9) nextMelodicChannel = 10;
        channel = nextMelodicChannel % 16;
        if (channel === 9) channel = 0;
        nextMelodicChannel = (nextMelodicChannel + 1) % 16;
      }

      const events: TrackEvent[] = [];
      const name = seq.partNames.get(pIdx);

      if (name) {
        const nameBytes = encodeAscii(name);
        events.push({
          tick: 0,
          order: 0,
          bytes: [0xff, 0x03, ...encodeVlq(nameBytes.length), ...nameBytes],
        });
      }

      const program = partNotes[0]?.program ?? partCCs[0]?.program ?? partBends[0]?.program ?? 0;

      if (!isDrum) {
        events.push({ tick: 0, order: 0, bytes: [0xc0 | channel, program & 0x7f] });
      }

      for (const cc of partCCs) {
        const val = Math.max(0, Math.min(127, Math.round(cc.controlValue * 127)));
        events.push({
          tick: secToTick(cc.time),
          order: 0,
          bytes: [0xb0 | channel, cc.controlNumber & 0x7f, val],
        });
      }

      for (const pb of partBends) {
        const raw = Math.max(0, Math.min(16383, Math.round(pb.bend + 8192)));
        events.push({
          tick: secToTick(pb.time),
          order: 2,
          bytes: [0xe0 | channel, raw & 0x7f, (raw >> 7) & 0x7f],
        });
      }

      for (const n of partNotes) {
        const startTick = n.quantizedStartStep * TICKS_PER_STEP;
        const endTick = Math.max(startTick + 1, n.quantizedEndStep * TICKS_PER_STEP);
        const pitch = n.pitch & 0x7f;
        events.push({
          tick: startTick,
          order: 3,
          bytes: [0x90 | channel, pitch, DEFAULT_VELOCITY],
        });
        events.push({ tick: endTick, order: 1, bytes: [0x80 | channel, pitch, 0] });
      }

      tracks.push(encodeTrackChunk(events));
    }

    // MThd header
    const header = [
      0x4d,
      0x54,
      0x68,
      0x64, // "MThd"
      ...uint32BE(6),
      ...uint16BE(1), // Type 1 (multi-track)
      ...uint16BE(tracks.length),
      ...uint16BE(TICKS_PER_QUARTER),
    ];

    const totalLen = header.length + tracks.reduce((s, t) => s + t.length, 0);
    const out = new Uint8Array(totalLen);
    let offset = 0;
    out.set(header, offset);
    offset += header.length;

    for (const track of tracks) {
      out.set(track, offset);
      offset += track.length;
    }

    return out;
  }

  /**
   * The part's level and stereo position, as the two controllers every sequencer reads:
   * CC7 channel volume and CC10 pan, both set once at the top of the track.
   */
  private static pushMix(
    controlChanges: MidiExportControlChange[],
    mix: { volume: number; pan: number },
    instrument: number,
    program: number,
    isDrum: boolean,
  ): void {
    const cc = (controlNumber: number, value: number) =>
      controlChanges.push({
        time: 0,
        controlNumber,
        controlValue: Math.max(0, Math.min(127, Math.round(value))) / 127,
        instrument,
        program,
        isDrum: isDrum || undefined,
      });

    // Unity is CC7 100, the value a sequencer starts a track at, which leaves the top of
    // the range for the faders the mixer allows above unity.
    if (Math.round(mix.volume) !== 100) cc(7, mix.volume);
    // 64 is centre; the full sweep of our -100..100 lands just inside 0..127.
    if (Math.round(mix.pan) !== 0) cc(10, 64 + mix.pan * 0.63);
  }

  private static getProgramForInstrument(instrumentName: string): number {
    // Simple mapping for common instruments. Default to Piano (0)
    // MIDI General MIDI programs are 0-127
    const mapping: Record<string, number> = {
      piano: 0,
      violin: 40,
      cello: 42,
      flute: 73,
      trumpet: 56,
      guitar: 24,
      bass: 32,
      voice: 52, // Choir Aahs
      soprano: 52,
      alto: 52,
      tenor: 52,
      'bass-voice': 52,
      organ: 19,
      harpsichord: 6,
      clarinet: 71,
      oboe: 68,
      bassoon: 70,
      horn: 60,
      trombone: 57,
      tuba: 58,
      synth: 80,
    };

    const name = instrumentName.toLowerCase();

    for (const [key, prog] of Object.entries(mapping)) {
      if (name.includes(key)) return prog;
    }
    return 0; // Acoustic Grand Piano
  }
}
