import { InstrumentProfile } from '../performance/instrumentProfiles';
import { PerformanceEvent } from '../performance/types';

/** The per-note node `sample-player` hands back, with the parts we shape. */
interface SampleNode extends GainNode {
  source: AudioBufferSourceNode;
  env: AudioNode;
  stop: (when?: number) => void;
}

export interface RawSoundfont {
  play: (
    midi: number,
    when?: number,
    options?: {
      duration?: number;
      gain?: number;
      attack?: number;
      decay?: number;
      sustain?: number;
      release?: number;
      cents?: number;
      loop?: boolean;
    },
  ) => SampleNode | undefined;
  stop: (when?: number) => void;
}

/** Above this, the filter is effectively open. */
const OPEN_HZ = 18000;
/** How dark the most touch-sensitive instrument gets at its quietest. */
const CLOSED_HZ = 700;
/** Crossfade used when a held note outlasts its sample. */
const RETRIGGER_FADE_SEC = 0.22;

const midiToHz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

function sampleCurveAt<T extends { offsetSec: number }>(
  curve: readonly T[],
  offsetSec: number,
  getValue: (pt: T) => number,
): number {
  if (curve.length === 0) return 0;
  if (offsetSec <= curve[0].offsetSec) return getValue(curve[0]);
  for (let i = 1; i < curve.length; i++) {
    const prev = curve[i - 1];
    const curr = curve[i];

    if (offsetSec <= curr.offsetSec) {
      const span = curr.offsetSec - prev.offsetSec;
      const t = span > 1e-6 ? (offsetSec - prev.offsetSec) / span : 1;
      return getValue(prev) + t * (getValue(curr) - getValue(prev));
    }
  }
  return getValue(curve[curve.length - 1]);
}

/**
 * Plays one sampled instrument with continuous, per-note expression.
 *
 * A soundfont has a single recording of each note, so on its own it can only be
 * turned up and down. Everything that makes a real instrument expressive happens
 * *while* the note sounds — it brightens as it gets louder, it swells, it
 * vibrates, it bends — and all of that is added here, on the individual voice,
 * rather than on the part as a whole.
 */
export class SampleInstrument {
  private active: Set<SampleNode> = new Set();
  private teardowns: Set<() => void> = new Set();

  constructor(
    private readonly player: RawSoundfont,
    private readonly ctx: AudioContext,
    private readonly destination: AudioNode,
    private readonly profile: InstrumentProfile,
  ) {}

  /**
   * How bright this note should be.
   *
   * Loud playing excites more of an instrument's upper partials; a soundfont
   * cannot do that on its own, so the brightness is tracked with a filter. The
   * cutoff is never allowed below the note's own fundamental, or a quiet high
   * note would be filtered into silence.
   */
  private cutoffFor(event: PerformanceEvent): number {
    const t = Math.max(0, Math.min(1, this.profile.velocityToTimbre));
    if (t <= 0.001) return OPEN_HZ;

    const v = Math.max(0, Math.min(1, event.velocity / 1.1));
    const floorHz = OPEN_HZ * Math.pow(CLOSED_HZ / OPEN_HZ, t);
    const cutoff = floorHz * Math.pow(OPEN_HZ / floorHz, v) * (event.brightness ?? 1);

    return Math.max(midiToHz(event.midi) * 2.5, Math.min(OPEN_HZ, cutoff));
  }

  /**
   * A sustained note usually outlasts the recording of it. Rather than letting a
   * whole note in the strings die away halfway through, the sample is started
   * again underneath and faded across, which the slow fade-in hides.
   */
  private segmentsFor(durationSec: number): { offsetSec: number; lengthSec: number }[] {
    const hold = this.profile.sampleSustainSec;
    if (hold <= 0 || durationSec <= hold) return [{ offsetSec: 0, lengthSec: durationSec }];

    const segments: { offsetSec: number; lengthSec: number }[] = [];

    for (let t = 0; t < durationSec; t += hold) {
      segments.push({
        offsetSec: t,
        lengthSec: Math.min(hold + RETRIGGER_FADE_SEC, durationSec - t),
      });
    }
    return segments;
  }

  play(event: PerformanceEvent, when: number): void {
    const endSec = Math.max(
      event.durationSec,
      event.ringUntilSec != null ? event.ringUntilSec - event.startSec : 0,
    );
    const segments = this.segmentsFor(endSec);

    segments.forEach((segment, index) => {
      this.playSegment(
        event,
        when + segment.offsetSec,
        segment.offsetSec,
        segment.lengthSec,
        index > 0,
        endSec,
      );
    });
  }

  private playSegment(
    event: PerformanceEvent,
    when: number,
    segmentOffsetSec: number,
    lengthSec: number,
    faded: boolean,
    totalSec: number,
  ): void {
    const envelope = this.profile.envelope;
    // Pre-recorded soundfont samples already contain an onset transient, so non-bowed
    // instruments keep a very short envelope attack (< 18 ms) to stay locked to the beat.
    // Bowed strings are the exception: clamping their attack to 12 ms makes sustained
    // chords snap in like an accordion reed. Scale their bow onset smoothly with note
    // length so fast passages stay crisp while sustained chords bloom under the bow.
    let attackSec: number;

    if (faded) {
      attackSec = this.profile.bowedString ? 0.32 : RETRIGGER_FADE_SEC;
    } else if (this.profile.bowedString) {
      const sustainBlend = Math.max(0, Math.min(1, (totalSec - 0.22) / 0.45));
      const baseAttack =
        0.014 + sustainBlend * Math.max(0, Math.min(0.055, envelope.attack) - 0.014);
      attackSec = baseAttack * (event.attackSoftness ?? 1);
    } else {
      attackSec = Math.min(0.012, envelope.attack) * (event.attackSoftness ?? 1);
    }

    if (!faded && this.profile.velocityAttackSlew) {
      const slew = this.profile.velocityAttackSlew;
      const v = Math.max(0.04, Math.min(1.2, event.velocity));
      const factor = 1 + (0.64 - v) * slew * 0.6;
      attackSec = Math.max(0.001, attackSec * Math.max(0.5, Math.min(1.6, factor)));
    }
    if (!faded) {
      const maxAttackSec = this.profile.bowedString
        ? (event.attackSoftness ?? 1) > 1
          ? 0.085
          : 0.068
        : (event.attackSoftness ?? 1) > 1
          ? 0.03
          : 0.018;
      attackSec = Math.min(maxAttackSec, attackSec);
    }

    let releaseSec = event.choke ? 0.02 : envelope.release;

    if (!event.choke && this.profile.acousticRelease === 'piano') {
      if (event.midi >= 89) {
        releaseSec = Math.max(releaseSec, 1.35);
      } else if (event.midi <= 43) {
        releaseSec = Math.max(releaseSec, 0.55);
      } else if (event.midi <= 55) {
        releaseSec = Math.max(releaseSec, 0.42);
      }
    }

    const safeWhen = Math.max(0, this.ctx.currentTime ?? 0, when);
    const baseMidi = Math.round(event.midi);
    const microtonalCents = (event.midi - baseMidi) * 100;
    const node = this.player.play(baseMidi, safeWhen, {
      gain: Math.max(0.02, event.velocity),
      attack: attackSec,
      decay: envelope.decay,
      sustain: envelope.sustain,
      release: releaseSec,
    });
    if (!node) return;

    this.active.add(node);

    let filter: BiquadFilterNode | null = null;
    let shaper: GainNode | null = null;
    let panner: StereoPannerNode | null = null;
    let lfo: OscillatorNode | null = null;
    let lfoDepth: GainNode | null = null;
    let lfoAmDepth: GainNode | null = null;
    let connectedToDestination = false;
    const eqFilters: BiquadFilterNode[] = [];

    try {
      const cutoff = this.cutoffFor(event);
      shaper = this.ctx.createGain();
      shaper.gain.value = 1;

      // Rewire the voice out of the shared instrument output and into its own
      // chain, so this note alone can be shaped.
      node.disconnect();

      let lastNode: AudioNode = node;

      if (cutoff < OPEN_HZ - 1) {
        filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = cutoff;
        filter.Q.value = 0.6;
        lastNode.connect(filter);
        lastNode = filter;
      }

      // Acoustic body/formant EQ stage
      if (this.profile.eq && this.profile.eq.length > 0) {
        for (const band of this.profile.eq) {
          const eqNode = this.ctx.createBiquadFilter();
          eqNode.type = band.type;
          eqNode.frequency.value = band.freq;
          eqNode.gain.value = band.gainDb;
          if (band.Q != null) eqNode.Q.value = band.Q;
          lastNode.connect(eqNode);
          lastNode = eqNode;
          eqFilters.push(eqNode);
        }
      }

      lastNode.connect(shaper);
      if (this.ctx.createStereoPanner && this.profile.stereoWidth) {
        panner = this.ctx.createStereoPanner();
        const panOffset = Math.max(
          -1,
          Math.min(1, ((event.midi - 60) / 48) * this.profile.stereoWidth),
        );
        panner.pan.value = panOffset;
        shaper.connect(panner);
        panner.connect(this.destination);
      } else {
        shaper.connect(this.destination);
      }
      connectedToDestination = true;

      const noteStartWhen = safeWhen - segmentOffsetSec;
      const segmentEndOffsetSec = segmentOffsetSec + lengthSec;
      const gainCurve = event.gainCurve;
      const hasGainCurve = !!gainCurve && gainCurve.length > 0;

      // Crossfade a re-triggered segment in, and every segment but the last out.
      if (faded) {
        const fadeEndOffset = segmentOffsetSec + RETRIGGER_FADE_SEC;
        const targetGain = hasGainCurve
          ? Math.max(
              0.001,
              sampleCurveAt(gainCurve, fadeEndOffset, (p) => p.gain),
            )
          : 1;

        if (this.profile.bowedString) {
          // Smooth bow turnaround (cambio d'arco) without an abrupt bellows jump
          shaper.gain.setValueAtTime(0.02 * targetGain, safeWhen);
          shaper.gain.linearRampToValueAtTime(0.55 * targetGain, safeWhen + 0.14);
          shaper.gain.linearRampToValueAtTime(targetGain, safeWhen + 0.32);
        } else {
          shaper.gain.setValueAtTime(0, safeWhen);
          shaper.gain.linearRampToValueAtTime(targetGain, safeWhen + RETRIGGER_FADE_SEC);
        }
        if (filter && hasGainCurve) {
          const g0 = Math.max(
            0.01,
            sampleCurveAt(gainCurve, segmentOffsetSec, (p) => p.gain),
          );
          filter.frequency.setValueAtTime(Math.min(OPEN_HZ, cutoff * Math.sqrt(g0)), safeWhen);
          filter.frequency.linearRampToValueAtTime(
            Math.min(OPEN_HZ, cutoff * Math.sqrt(Math.max(0.01, targetGain))),
            safeWhen + RETRIGGER_FADE_SEC,
          );
        }
      }

      // Continuous loudness and dynamic timbre: swells, fp, and hairpins across a held note.
      if (hasGainCurve) {
        const minOffset = faded ? segmentOffsetSec + RETRIGGER_FADE_SEC : segmentOffsetSec;

        if (!faded) {
          const g0 = sampleCurveAt(gainCurve, segmentOffsetSec, (p) => p.gain);
          shaper.gain.setValueAtTime(g0, safeWhen);
          if (filter) {
            const f0 = Math.min(OPEN_HZ, cutoff * Math.sqrt(Math.max(0.01, g0)));
            filter.frequency.setValueAtTime(f0, safeWhen);
          }
        }
        for (const point of gainCurve) {
          if (point.offsetSec <= minOffset + 1e-4) continue;
          if (point.offsetSec > segmentEndOffsetSec + 1e-4) break;
          const pointTime = Math.max(safeWhen, noteStartWhen + point.offsetSec);
          shaper.gain.linearRampToValueAtTime(Math.max(0.001, point.gain), pointTime);
          if (filter) {
            const fp = Math.min(OPEN_HZ, cutoff * Math.sqrt(Math.max(0.01, point.gain)));
            filter.frequency.linearRampToValueAtTime(fp, pointTime);
          }
        }
      }

      // Prefer `detune`, which is expressed in cents and leaves playback speed
      // alone. Not every engine exposes it on a buffer source, so `playbackRate`
      // is the fallback: for the small deviations used here, resampling is
      // indistinguishable from detuning.
      const detune = node.source.detune as AudioParam | undefined;
      const rate = node.source.playbackRate as AudioParam | undefined;
      const pitch = detune ?? rate;
      const toParam = (cents: number) =>
        detune ? cents + microtonalCents : Math.pow(2, (cents + microtonalCents) / 1200);

      if (pitch && event.pitchCurve && event.pitchCurve.length > 0) {
        const startCents = sampleCurveAt(event.pitchCurve, segmentOffsetSec, (p) => p.cents);
        pitch.setValueAtTime(toParam(startCents), safeWhen);
        for (const point of event.pitchCurve) {
          if (point.offsetSec <= segmentOffsetSec + 1e-4) continue;
          if (point.offsetSec > segmentEndOffsetSec + 1e-4) break;
          pitch.linearRampToValueAtTime(
            toParam(point.cents),
            Math.max(safeWhen, noteStartWhen + point.offsetSec),
          );
        }
      } else if (pitch && Math.abs(microtonalCents) > 0.1) {
        pitch.setValueAtTime(toParam(0), safeWhen);
      }

      // Vibrato as an oscillator summed onto the pitch parameter (FM) and/or shaper gain (AM tremolo)
      if (event.vibrato) {
        lfo = this.ctx.createOscillator();
        lfo.type = 'sine';
        // Subtle deterministic per-note rate variation (±4%) so simultaneous string/wind
        // voices never wobble in robotic phase-locked unison.
        const rateJitter =
          (((Math.round(event.midi * 13 + event.startSec * 7) % 9) - 4) / 4) * 0.04;
        lfo.frequency.value = event.vibrato.rateHz * (1 + rateJitter);

        const onsetSec = Math.max(0.001, event.vibrato.onsetSec);
        const startProgress = Math.min(1, segmentOffsetSec / onsetSec);
        const remainingOnsetSec = Math.max(0, onsetSec - segmentOffsetSec);

        if (pitch && event.vibrato.depthCents > 0) {
          const depth = detune
            ? event.vibrato.depthCents
            : Math.pow(2, event.vibrato.depthCents / 1200) - 1;
          lfoDepth = this.ctx.createGain();
          lfoDepth.gain.setValueAtTime(depth * startProgress, safeWhen);
          if (remainingOnsetSec > 1e-4) {
            lfoDepth.gain.linearRampToValueAtTime(depth, safeWhen + remainingOnsetSec);
          }
          lfo.connect(lfoDepth);
          lfoDepth.connect(pitch);
        }

        // Amplitude modulation (AM) vibrato for realistic warmth and vocal/string/vibraphone shimmer
        const amDepth = event.vibrato.amDepth ?? 0;

        if (amDepth > 0 && shaper) {
          lfoAmDepth = this.ctx.createGain();
          lfoAmDepth.gain.setValueAtTime(amDepth * startProgress, safeWhen);
          if (remainingOnsetSec > 1e-4) {
            lfoAmDepth.gain.linearRampToValueAtTime(amDepth, safeWhen + remainingOnsetSec);
          }
          lfo.connect(lfoAmDepth);
          lfoAmDepth.connect(shaper.gain);
        }

        lfo.start(safeWhen);
        lfo.stop(safeWhen + Math.min(totalSec - segmentOffsetSec, lengthSec) + 0.3);
      }

      node.stop(safeWhen + lengthSec);
    } catch {
      // Any failure to shape the note must still leave it audible.
      if (!connectedToDestination) {
        try {
          node.connect(this.destination);
        } catch {
          // Ignore fallback connection errors.
        }
      }
      try {
        node.stop(safeWhen + lengthSec);
      } catch {
        // Ignore stop errors.
      }
    }

    const cleanup = () => {
      this.active.delete(node);
      this.teardowns.delete(cleanup);
      try {
        filter?.disconnect();
        eqFilters.forEach((eq) => eq.disconnect());
        shaper?.disconnect();
        panner?.disconnect();
        lfoDepth?.disconnect();
        lfoAmDepth?.disconnect();
        lfo?.disconnect();
      } catch {
        // Ignore teardown races.
      }
    };
    this.teardowns.add(cleanup);

    try {
      node.source.addEventListener('ended', cleanup, { once: true });
    } catch {
      cleanup();
    }
  }

  stopAll(): void {
    try {
      this.player.stop();
    } catch {
      // Ignore.
    }
    this.active.forEach((node) => {
      try {
        node.stop();
      } catch {
        // Ignore.
      }
    });
    this.active.clear();
    Array.from(this.teardowns).forEach((fn) => fn());
  }
}
