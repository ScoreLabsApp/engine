import { chordPitchClasses, chordRootPitchClass, parseChordSymbol } from '@scorelabs/core';

import { InstrumentPreset } from '../../models/Instrument';
import { Score } from '../../models/Score';
import { MeasureTiming, PerformanceEvent } from '../performance/types';

/**
 * Pure Web Audio DSP enhancers that improve playback realism across ALL sound banks
 * (FluidR3, Studio HD, SpessaSynth, Synth) with zero external licensing.
 */

export interface ChannelDspChain {
  input: AudioNode;
  output: AudioNode;
  dispose: () => void;
}

/**
 * Soft-clipping tube overdrive curve for electric guitar warmth.
 */
function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Vocal formant EQ presets (Hz, gain dB, Q) so Soprano, Alto, Tenor, and Bass
 * sound distinct instead of sharing one monolithic `choir_aahs` timbre.
 */
const VOCAL_FORMANTS: Record<string, Array<{ freq: number; gainDb: number; q: number }>> = {
  [InstrumentPreset.Soprano]: [
    { freq: 820, gainDb: 2.5, q: 2.2 },
    { freq: 2950, gainDb: 3.0, q: 2.8 },
    { freq: 240, gainDb: -3.0, q: 1.0 },
  ],
  [InstrumentPreset.MezzoSoprano]: [
    { freq: 720, gainDb: 2.0, q: 2.0 },
    { freq: 2650, gainDb: 2.0, q: 2.5 },
  ],
  [InstrumentPreset.Alto]: [
    { freq: 620, gainDb: 2.8, q: 2.0 },
    { freq: 2250, gainDb: 1.5, q: 2.5 },
    { freq: 4200, gainDb: -2.0, q: 1.2 },
  ],
  [InstrumentPreset.Tenor]: [
    { freq: 520, gainDb: 2.5, q: 2.0 },
    { freq: 2700, gainDb: 2.8, q: 3.0 }, // Singer's formant
  ],
  [InstrumentPreset.BaritoneVoice]: [
    { freq: 420, gainDb: 2.8, q: 1.8 },
    { freq: 2450, gainDb: 2.0, q: 2.8 },
    { freq: 4500, gainDb: -2.5, q: 1.0 },
  ],
  [InstrumentPreset.BassVoice]: [
    { freq: 310, gainDb: 3.5, q: 1.6 },
    { freq: 2200, gainDb: 1.5, q: 2.6 },
    { freq: 3800, gainDb: -3.5, q: 1.0 },
  ],
};

/**
 * Builds an optional Web Audio DSP insert chain for instruments that benefit from
 * physical body/amp/formant shaping (`electric-guitar` amp/cab, `ukulele`/`mandolin`
 * bright body resonance, and distinct SATB vocal formants).
 */
export function createInstrumentDspChain(
  ctx: AudioContext,
  sound?: string,
): ChannelDspChain | null {
  if (!sound) return null;

  // 1. Electric Guitar Amp + 1x12 Cabinet simulation
  if (sound === InstrumentPreset.ElectricGuitar) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(1.6);
    shaper.oversample = '2x';

    const cabLow = ctx.createBiquadFilter();
    cabLow.type = 'highpass';
    cabLow.frequency.value = 95;

    const cabBody = ctx.createBiquadFilter();
    cabBody.type = 'peaking';
    cabBody.frequency.value = 1150;
    cabBody.Q.value = 1.1;
    cabBody.gain.value = 3.2;

    const cabRollOff = ctx.createBiquadFilter();
    cabRollOff.type = 'lowpass';
    cabRollOff.frequency.value = 4600;
    cabRollOff.Q.value = 0.85;

    shaper.connect(cabLow);
    cabLow.connect(cabBody);
    cabBody.connect(cabRollOff);

    return {
      input: shaper,
      output: cabRollOff,
      dispose: () => {
        try {
          shaper.disconnect();
          cabLow.disconnect();
          cabBody.disconnect();
          cabRollOff.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
      },
    };
  }

  // 2. Ukulele / Mandolin compact acoustic body shaping
  if (sound === InstrumentPreset.Ukulele || sound === InstrumentPreset.Mandolin) {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = sound === InstrumentPreset.Ukulele ? 220 : 280;

    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = sound === InstrumentPreset.Ukulele ? 1400 : 2100;
    body.Q.value = 1.5;
    body.gain.value = 3.0;

    hp.connect(body);
    return {
      input: hp,
      output: body,
      dispose: () => {
        try {
          hp.disconnect();
          body.disconnect();
        } catch {
          // Ignore.
        }
      },
    };
  }

  // 3. Distinct SATB Vocal Formant Banks
  const formants = VOCAL_FORMANTS[sound];

  if (formants && formants.length > 0) {
    const nodes = formants.map((f) => {
      const bq = ctx.createBiquadFilter();
      bq.type = 'peaking';
      bq.frequency.value = f.freq;
      bq.gain.value = f.gainDb;
      bq.Q.value = f.q;
      return bq;
    });

    for (let i = 0; i < nodes.length - 1; i++) {
      nodes[i].connect(nodes[i + 1]);
    }
    return {
      input: nodes[0],
      output: nodes[nodes.length - 1],
      dispose: () => {
        nodes.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // Ignore.
          }
        });
      },
    };
  }

  return null;
}

/**
 * Generates voiced piano accompaniment `PerformanceEvent`s from chord symbols
 * attached to notes across the score, aligned to `measureTimings`.
 */
export function buildChordAccompanimentEvents(
  score: Score,
  measureTimings: readonly MeasureTiming[],
): PerformanceEvent[] {
  const events: PerformanceEvent[] = [];
  if (measureTimings.length === 0 || score.parts.length === 0) return events;

  // Read chord symbols from the first part/staff that has them.
  const sourcePart =
    score.parts.find((p) =>
      p.staves.some((st) =>
        st.measures.some((m) =>
          m.voices.some((v) => v.some((ns) => ns.notes.some((n) => Boolean(n.chord)))),
        ),
      ),
    ) ?? score.parts[0];
  const staff = sourcePart?.staves[0];
  if (!staff) return events;

  for (const timing of measureTimings) {
    const measure = staff.measures[timing.measureIndex];
    if (!measure) continue;

    // Collect chord symbols with their beat offset inside the measure.
    const voice = measure.voices[0] ?? [];
    const msPerQuarter = timing.msPerQuarter || 500;
    const secPerQuarter = msPerQuarter / 1000;
    const found: Array<{ offsetSec: number; symbol: string }> = [];

    let beatQuarters = 0;

    for (const ns of voice) {
      const chordNote = ns.notes.find((n) => Boolean(n.chord));

      if (chordNote?.chord) {
        found.push({ offsetSec: beatQuarters * secPerQuarter, symbol: chordNote.chord });
      }
      beatQuarters += ns.getDurationValue();
    }

    for (let i = 0; i < found.length; i++) {
      const curr = found[i];
      const nextOffset = i + 1 < found.length ? found[i + 1].offsetSec : timing.duration;
      const dur = Math.max(0.18, nextOffset - curr.offsetSec - 0.03);
      const parsed = parseChordSymbol(curr.symbol);
      if (!parsed) continue;

      const rootPc = chordRootPitchClass(parsed);
      const pcs = chordPitchClasses(parsed);
      const bassMidi = 48 + rootPc; // C3..B3
      const midis = [bassMidi, ...pcs.map((pc) => 60 + pc)]; // C4..B4 close voicing

      for (const midi of midis) {
        events.push({
          midi,
          startSec: timing.startTime + curr.offsetSec,
          durationSec: dur,
          velocity: 0.48,
          articulation: 'sustain',
        });
      }
    }
  }

  return events;
}
