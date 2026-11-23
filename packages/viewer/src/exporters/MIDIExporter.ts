import type * as MM from '@magenta/music';
import { isUnpitchedInstrument, mixerChannel, resolveUnpitched } from '@scorelabs/core';

import { effectiveMidiNumber } from '../../audio/performance/expressive';
import { computeVoicePlaybackDurations } from '../../audio/performance/spans';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';

/**
 * MIDI Exporter using @magenta/music.
 * Imported dynamically — @magenta/music bundles its own copy of Tone.js, so loading it
 * eagerly would double up Tone.js on every page even when MIDI export is never used.
 */
export class MIDIExporter {
  public static async export(score: Score): Promise<Uint8Array> {
    const mm = await import('@magenta/music');

    // Create a NoteSequence with 24 steps per quarter note so feathered beams,
    // tuplets, and 32nd/64th notes preserve their timing resolution.
    const STEPS_PER_QUARTER = 24;
    const ns = mm.sequences.createQuantizedNoteSequence(STEPS_PER_QUARTER);
    ns.quantizationInfo = { stepsPerQuarter: STEPS_PER_QUARTER };
    if (!ns.pitchBends) ns.pitchBends = [];

    const qpm = score.bpm || 120;

    // Set tempo from score
    ns.tempos = [
      {
        time: 0,
        qpm,
      },
    ];

    let totalSteps = 0;
    const measureCount = score.getMeasureCount();

    // Calculate total steps based on the first part
    if (score.parts.length > 0) {
      for (let mIdx = 0; mIdx < measureCount; mIdx++) {
        const beats =
          score.measureMetadata[mIdx]?.timeSignature?.beats || score.timeSignature.beats;
        const beatType =
          score.measureMetadata[mIdx]?.timeSignature?.beatType || score.timeSignature.beatType;
        totalSteps += Math.round(beats * (4 / beatType) * STEPS_PER_QUARTER);
      }
    }
    ns.totalQuantizedSteps = totalSteps;

    // Convert notes from all parts
    score.parts.forEach((part, pIdx: number) => {
      const isDrumPart = isUnpitchedInstrument(part.instrument);
      const mix = mixerChannel(score.mixer, part.id);

      // A muted part is left out of the file rather than written silently: an exported
      // MIDI is a deliverable, and a track at volume zero is a trap for whoever opens it.
      if (mix.muted) return;

      const program = isDrumPart
        ? 0
        : (part.instrument?.midiProgram ??
          this.getProgramForInstrument(part.instrument?.name || ''));

      this.pushMix(ns, mix, pIdx, program, isDrumPart);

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
                  ns.notes!.push({
                    pitch: baseMidi,
                    isDrum: isDrumPart || undefined,
                    instrument: pIdx,
                    program,
                    quantizedStartStep: startStep,
                    quantizedEndStep: endStep,
                  } as MM.NoteSequence.INote);

                  if (!isDrumPart) {
                    const microSemitones = effMidi - baseMidi;

                    if (Math.abs(microSemitones) > 1e-3) {
                      // Standard ±2 semitone pitch-bend range: 4096 units per semitone
                      const bendVal = Math.max(
                        -8192,
                        Math.min(8191, Math.round(microSemitones * 4096)),
                      );
                      this.pushPitchBend(ns, startTimeSec, bendVal, pIdx, program);
                      this.pushPitchBend(ns, endTimeSec, 0, pIdx, program);
                    } else if (note.whammyBar) {
                      const spanSec = Math.max(0.02, endTimeSec - startTimeSec);

                      if (note.whammyBar === 'dive') {
                        this.pushPitchBend(ns, startTimeSec, 0, pIdx, program);
                        this.pushPitchBend(ns, startTimeSec + spanSec * 0.5, -4096, pIdx, program);
                        this.pushPitchBend(ns, startTimeSec + spanSec * 0.9, -8192, pIdx, program);
                        this.pushPitchBend(ns, endTimeSec, 0, pIdx, program);
                      } else if (note.whammyBar === 'scoop') {
                        this.pushPitchBend(ns, startTimeSec, -4096, pIdx, program);
                        this.pushPitchBend(ns, startTimeSec + spanSec * 0.4, 0, pIdx, program);
                      } else if (note.whammyBar === 'dip') {
                        this.pushPitchBend(ns, startTimeSec, 0, pIdx, program);
                        this.pushPitchBend(ns, startTimeSec + spanSec * 0.25, -4096, pIdx, program);
                        this.pushPitchBend(ns, startTimeSec + spanSec * 0.5, 0, pIdx, program);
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

    // Unquantize to get seconds-based timing for MIDI conversion
    const unquantizedNs = mm.sequences.unquantizeSequence(ns);

    if (ns.pitchBends && ns.pitchBends.length > 0) {
      unquantizedNs.pitchBends = ns.pitchBends;
    }

    // Convert to MIDI bytes
    return mm.sequenceProtoToMidi(unquantizedNs);
  }

  private static pushPitchBend(
    ns: MM.INoteSequence,
    time: number,
    bend: number,
    instrument: number,
    program: number,
  ): void {
    if (!ns.pitchBends) ns.pitchBends = [];
    ns.pitchBends.push({
      time,
      bend,
      instrument,
      program,
    } as MM.NoteSequence.IPitchBend);
  }

  /**
   * The part's level and stereo position, as the two controllers every sequencer reads:
   * CC7 channel volume and CC10 pan, both set once at the top of the track.
   *
   * `controlValue` has to be normalised 0-1 rather than the 0-127 its name suggests —
   * the MIDI writer multiplies by 127 on its way out, so a raw 0-127 here would be
   * written as garbage.
   */
  private static pushMix(
    ns: MM.INoteSequence,
    mix: { volume: number; pan: number },
    instrument: number,
    program: number,
    isDrum: boolean,
  ): void {
    const cc = (controlNumber: number, value: number) =>
      ns.controlChanges!.push({
        time: 0,
        controlNumber,
        controlValue: Math.max(0, Math.min(127, Math.round(value))) / 127,
        instrument,
        program,
        isDrum: isDrum || undefined,
      } as MM.NoteSequence.IControlChange);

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

    for (const key in mapping) {
      if (name.includes(key)) return mapping[key];
    }
    return 0;
  }
}
