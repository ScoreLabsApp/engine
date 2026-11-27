import {
  PRESET_INSTRUMENTS,
  getInstrumentByProgram,
  guessInstrumentByName,
} from '../models/Instrument.js';
import { MeasureJSON } from '../models/Measure.js';
import { NoteJSON } from '../models/Note.js';
import { NoteSetJSON } from '../models/NoteSet.js';
import { PartJSON } from '../models/Part.js';
import { ScoreJSON } from '../models/Score.js';
import { StaffJSON } from '../models/Staff.js';
import { BarlineStyle } from '../types/BarlineStyle.js';
import { Clef } from '../types/Clef.js';
import { Duration, decomposeDuration } from '../types/Duration.js';
import { TimeSignature } from '../types/TimeSignature.js';

export interface MidiParsedTrack {
  name?: string;
  channel?: number;
  program?: number;
  notes: MidiTrackNote[];
}

export interface MidiTrackNote {
  midi: number;
  startTick: number;
  durationTicks: number;
  velocity: number;
}

interface MidiTempoEvent {
  tick: number;
  bpm: number;
}

interface MidiTimeSigEvent {
  tick: number;
  timeSignature: TimeSignature;
}

interface MidiKeySigEvent {
  tick: number;
  fifths: number;
}

const ONSET_QUANTIZATION_QUARTERS = [
  0,
  1 / 12,
  1 / 8,
  1 / 6,
  1 / 4,
  1 / 3,
  3 / 8,
  1 / 2,
  2 / 3,
  3 / 4,
  1,
  1.5,
  2,
  3,
  4,
];

function quantizeToCandidates(value: number, candidates: number[]): number {
  let best = candidates[0];
  let bestDist = Math.abs(value - best);

  for (let i = 1; i < candidates.length; i++) {
    const dist = Math.abs(value - candidates[i]);

    if (dist < bestDist) {
      best = candidates[i];
      bestDist = dist;
    }
  }
  return best;
}

function midiPitchToNoteJSON(midi: number, fifths: number = 0): NoteJSON['pitch'] {
  // Chromatic note steps: 0=C, 1=D, 2=E, 3=F, 4=G, 5=A, 6=B
  const chromaticStepSharp = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  const chromaticStepFlat = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
  const altSharp = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  const altFlat = [0, -1, 0, -1, 0, 0, -1, 0, -1, 0, -1, 0];

  const semitone = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const useSharps = fifths >= 0;

  const step = useSharps ? chromaticStepSharp[semitone] : chromaticStepFlat[semitone];
  const alter = useSharps ? altSharp[semitone] : altFlat[semitone];

  return {
    midiNumber: midi,
    step,
    octave,
    alter,
  };
}

export class MidiParser {
  static parse(buffer: ArrayBuffer | Uint8Array): ScoreJSON {
    const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let offset = 0;

    const readString = (len: number): string => {
      let str = '';

      for (let i = 0; i < len; i++) {
        str += String.fromCharCode(data[offset++]);
      }
      return str;
    };

    const readUint16 = (): number => {
      const val = (data[offset] << 8) | data[offset + 1];
      offset += 2;
      return val;
    };

    const readUint32 = (): number => {
      const val =
        (data[offset] << 24) |
        (data[offset + 1] << 16) |
        (data[offset + 2] << 8) |
        data[offset + 3];
      offset += 4;
      return val >>> 0; // Unsigned 32-bit
    };

    const readVarInt = (): number => {
      let val = 0;

      while (offset < data.length) {
        const byte = data[offset++];
        val = (val << 7) | (byte & 0x7f);
        if ((byte & 0x80) === 0) break;
      }
      return val;
    };

    // Header Check
    const headerChunk = readString(4);

    if (headerChunk !== 'MThd') {
      throw new Error(`Invalid MIDI file: Expected 'MThd' header, found '${headerChunk}'`);
    }

    const headerLength = readUint32();
    readUint16(); // format (0, 1, or 2)
    const numTracks = readUint16();
    const division = readUint16();

    // Skip extra header bytes if any
    if (headerLength > 6) {
      offset += headerLength - 6;
    }

    // division: if positive, ticks per quarter note
    const ticksPerQuarter = (division & 0x8000) === 0 ? division : 480;

    let scoreTitle = 'MIDI Score';
    const tempoEvents: MidiTempoEvent[] = [];
    const timeSigEvents: MidiTimeSigEvent[] = [];
    const keySigEvents: MidiKeySigEvent[] = [];
    const rawTracks: MidiParsedTrack[] = [];

    // Parse each track
    for (let t = 0; t < numTracks && offset < data.length; t++) {
      const trackChunk = readString(4);

      if (trackChunk !== 'MTrk') {
        // Skip unrecognised chunk if safe, or break
        break;
      }

      const trackLength = readUint32();
      const trackEnd = offset + trackLength;

      let currentTick = 0;
      let runningStatus = 0;
      let trackName: string | undefined;
      let trackProgram: number | undefined;
      let trackChannel: number | undefined;
      const activeNotes = new Map<number, Array<{ tick: number; velocity: number }>>();
      const notes: MidiTrackNote[] = [];

      while (offset < trackEnd && offset < data.length) {
        const deltaTime = readVarInt();
        currentTick += deltaTime;

        let statusByte = data[offset];

        if (statusByte >= 0x80) {
          offset++;
          runningStatus = statusByte;
        } else {
          // Running status
          statusByte = runningStatus;
        }

        const messageType = statusByte & 0xf0;
        const channel = statusByte & 0x0f;

        if (trackChannel === undefined && messageType >= 0x80 && messageType <= 0xe0) {
          trackChannel = channel;
        }

        if (statusByte === 0xff) {
          // Meta Event
          const metaType = data[offset++];
          const metaLength = readVarInt();
          const metaEnd = offset + metaLength;

          if (metaType === 0x01 || metaType === 0x03) {
            // Text or Track Name
            let text = '';

            for (let i = offset; i < metaEnd; i++) {
              text += String.fromCharCode(data[i]);
            }
            if (metaType === 0x03) {
              trackName = text.trim();
              if (t === 0 && scoreTitle === 'MIDI Score' && trackName) {
                scoreTitle = trackName;
              }
            }
          } else if (metaType === 0x51 && metaLength === 3) {
            // Tempo: 3 bytes microsec per quarter
            const usPerQuarter = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2];
            const bpm = Math.round(60000000 / usPerQuarter);
            tempoEvents.push({ tick: currentTick, bpm });
          } else if (metaType === 0x58 && metaLength >= 2) {
            // Time signature: nn, dd, cc, bb
            const numerator = data[offset];
            const denominator = Math.pow(2, data[offset + 1]);
            timeSigEvents.push({
              tick: currentTick,
              timeSignature: { beats: numerator, beatType: denominator },
            });
          } else if (metaType === 0x59 && metaLength >= 2) {
            // Key signature: sf (signed byte), mi
            let sf = data[offset];
            if (sf > 127) sf -= 256; // signed int8
            keySigEvents.push({ tick: currentTick, fifths: sf });
          }

          offset = metaEnd;
        } else if (statusByte === 0xf0 || statusByte === 0xf7) {
          // SysEx
          const sysexLength = readVarInt();
          offset += sysexLength;
        } else if (messageType === 0x90) {
          // Note On
          const noteNumber = data[offset++];
          const velocity = data[offset++];

          if (velocity > 0) {
            const list = activeNotes.get(noteNumber) || [];
            list.push({ tick: currentTick, velocity });
            activeNotes.set(noteNumber, list);
          } else {
            // Note off
            const list = activeNotes.get(noteNumber);

            if (list && list.length > 0) {
              const start = list.shift()!;
              notes.push({
                midi: noteNumber,
                startTick: start.tick,
                durationTicks: Math.max(1, currentTick - start.tick),
                velocity: start.velocity,
              });
            }
          }
        } else if (messageType === 0x80) {
          // Note Off
          const noteNumber = data[offset++];
          offset++; // skip velocity
          const list = activeNotes.get(noteNumber);

          if (list && list.length > 0) {
            const start = list.shift()!;
            notes.push({
              midi: noteNumber,
              startTick: start.tick,
              durationTicks: Math.max(1, currentTick - start.tick),
              velocity: start.velocity,
            });
          }
        } else if (messageType === 0xc0) {
          // Program Change
          const program = data[offset++];

          if (trackProgram === undefined) {
            trackProgram = program;
          }
        } else if (messageType === 0xa0 || messageType === 0xb0 || messageType === 0xe0) {
          // 2-byte messages
          offset += 2;
        } else if (messageType === 0xd0) {
          // 1-byte message
          offset += 1;
        }
      }

      // Flush any remaining active notes
      for (const [noteNumber, list] of activeNotes.entries()) {
        for (const start of list) {
          notes.push({
            midi: noteNumber,
            startTick: start.tick,
            durationTicks: Math.max(1, currentTick - start.tick),
            velocity: start.velocity,
          });
        }
      }

      if (notes.length > 0 || trackName) {
        rawTracks.push({
          name: trackName,
          channel: trackChannel,
          program: trackProgram,
          notes,
        });
      }
    }

    // Default BPM / TimeSig / KeySig
    const globalBpm = tempoEvents[0]?.bpm || 120;
    const initialTimeSig: TimeSignature = timeSigEvents[0]?.timeSignature || {
      beats: 4,
      beatType: 4,
    };
    const initialFifths = keySigEvents[0]?.fifths || 0;

    // Filter tracks that actually contain notes
    const tracksWithNotes = rawTracks.filter((t) => t.notes.length > 0);

    if (tracksWithNotes.length === 0) {
      // Fallback empty score
      const defaultMeasure: MeasureJSON = {
        voices: [
          [
            {
              notes: [{ duration: Duration.Whole, isRest: true, dotCount: 0 }],
            },
          ],
        ],
        barlineStyle: BarlineStyle.Final,
      };
      return {
        title: scoreTitle,
        composer: 'MIDI Import',
        timeSignature: initialTimeSig,
        keySignature: { fifths: initialFifths },
        bpm: globalBpm,
        parts: [
          {
            name: 'Piano',
            instrument: PRESET_INSTRUMENTS.piano.toJSON(),
            staves: [{ clef: Clef.Treble, measures: [defaultMeasure] }],
          },
        ],
      };
    }

    // Find max tick to determine total measures needed
    let maxTick = 0;

    for (const trk of tracksWithNotes) {
      for (const n of trk.notes) {
        maxTick = Math.max(maxTick, n.startTick + n.durationTicks);
      }
    }

    const measureLengthQuarters = (initialTimeSig.beats * 4) / initialTimeSig.beatType;
    const ticksPerMeasure = ticksPerQuarter * measureLengthQuarters;
    const totalMeasures = Math.max(1, Math.ceil(maxTick / ticksPerMeasure));

    // Convert tracks to Parts
    const parts: PartJSON[] = tracksWithNotes.map((trk, trackIdx) => {
      const partName = trk.name || `Track ${trackIdx + 1}`;
      const instrument =
        trk.program !== undefined
          ? getInstrumentByProgram(trk.program)
          : guessInstrumentByName(partName);

      // Determine appropriate clef: Treble or Bass based on average pitch
      const avgPitch =
        trk.notes.reduce((sum, n) => sum + n.midi, 0) / Math.max(1, trk.notes.length);
      const clef = avgPitch < 55 ? Clef.Bass : Clef.Treble;

      // Group notes into measure buckets
      const measureBuckets: Array<
        Array<{
          midiNumbers: number[];
          onsetQuarter: number;
          durationQuarter: number;
        }>
      > = Array.from({ length: totalMeasures }, () => []);

      // Sort notes chronologically
      const sortedNotes = [...trk.notes].sort(
        (a, b) => a.startTick - b.startTick || a.midi - b.midi,
      );

      // Cluster chords (notes starting within 30ms or small tick delta)
      const chordToleranceTicks = Math.max(10, Math.round(ticksPerQuarter * 0.05));
      const clustered: Array<{
        midiNumbers: number[];
        startTick: number;
        durationTicks: number;
      }> = [];

      for (const n of sortedNotes) {
        const last = clustered[clustered.length - 1];

        if (last && Math.abs(n.startTick - last.startTick) <= chordToleranceTicks) {
          if (!last.midiNumbers.includes(n.midi)) {
            last.midiNumbers.push(n.midi);
            last.midiNumbers.sort((a, b) => a - b);
          }
          last.durationTicks = Math.max(last.durationTicks, n.durationTicks);
        } else {
          clustered.push({
            midiNumbers: [n.midi],
            startTick: n.startTick,
            durationTicks: n.durationTicks,
          });
        }
      }

      for (const cluster of clustered) {
        const startQuarterTotal = cluster.startTick / ticksPerQuarter;
        const durationQuarter = Math.max(0.0625, cluster.durationTicks / ticksPerQuarter);

        const mIdx = Math.floor(startQuarterTotal / measureLengthQuarters);

        if (mIdx < totalMeasures) {
          const onsetInMeasure = startQuarterTotal - mIdx * measureLengthQuarters;
          measureBuckets[mIdx].push({
            midiNumbers: cluster.midiNumbers,
            onsetQuarter: onsetInMeasure,
            durationQuarter,
          });
        }
      }

      // Build MeasureJSON objects for this staff
      const measures: MeasureJSON[] = [];

      for (let m = 0; m < totalMeasures; m++) {
        const items = measureBuckets[m] || [];
        items.sort((a, b) => a.onsetQuarter - b.onsetQuarter);

        const voiceNotes: NoteSetJSON[] = [];
        let cursor = 0;

        for (const item of items) {
          const rawOnset = Math.max(0, Math.min(measureLengthQuarters, item.onsetQuarter));
          const onset = quantizeToCandidates(rawOnset, ONSET_QUANTIZATION_QUARTERS);

          // Insert rests if there is a gap between cursor and onset
          if (onset > cursor + 0.001) {
            const restDur = onset - cursor;
            const decomposedRests = decomposeDuration(restDur);

            for (const r of decomposedRests) {
              voiceNotes.push({
                notes: [
                  {
                    duration: r.duration,
                    isRest: true,
                    dotCount: r.dotCount,
                  },
                ],
              });
            }
          }

          // Quantize note duration
          const maxAllowedDur = Math.max(0.0625, measureLengthQuarters - onset);
          const rawDur = Math.max(0.0625, Math.min(maxAllowedDur, item.durationQuarter));
          const decomposedNotes = decomposeDuration(rawDur);
          const firstDur = decomposedNotes[0] || {
            duration: Duration.Quarter,
            dotCount: 0,
            val: 1,
          };

          const notesInSet: NoteJSON[] = item.midiNumbers.map((midi) => ({
            duration: firstDur.duration,
            isRest: false,
            dotCount: firstDur.dotCount,
            pitch: midiPitchToNoteJSON(midi, initialFifths),
          }));

          voiceNotes.push({ notes: notesInSet });
          cursor = Math.min(measureLengthQuarters, onset + firstDur.val);
        }

        // Fill remainder of measure with rest if needed
        if (cursor < measureLengthQuarters - 0.001) {
          const restDur = measureLengthQuarters - cursor;
          const decomposedRests = decomposeDuration(restDur);

          for (const r of decomposedRests) {
            voiceNotes.push({
              notes: [
                {
                  duration: r.duration,
                  isRest: true,
                  dotCount: r.dotCount,
                },
              ],
            });
          }
        }

        if (voiceNotes.length === 0) {
          const decomposedRests = decomposeDuration(measureLengthQuarters);

          for (const r of decomposedRests) {
            voiceNotes.push({
              notes: [
                {
                  duration: r.duration,
                  isRest: true,
                  dotCount: r.dotCount,
                },
              ],
            });
          }
        }

        measures.push({
          voices: [voiceNotes],
          barlineStyle: m === totalMeasures - 1 ? BarlineStyle.Final : BarlineStyle.Regular,
        });
      }

      const staff: StaffJSON = {
        clef,
        measures,
      };

      return {
        name: partName,
        instrument: instrument.toJSON(),
        staves: [staff],
      };
    });

    return {
      title: scoreTitle,
      composer: 'MIDI Import',
      timeSignature: initialTimeSig,
      keySignature: { fifths: initialFifths },
      bpm: globalBpm,
      parts,
    };
  }
}
