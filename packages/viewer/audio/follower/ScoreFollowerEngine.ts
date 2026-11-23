import { CompiledFollowerScore, FollowerStep, chromaCosineSimilarity } from './scoreCompiler';

export type FollowerInstrumentProfile = 'violin' | 'piano' | 'generic';

export type FollowerStatus =
  | 'waiting-for-start'
  | 'tracking'
  | 'tracking-accompaniment'
  | 'coasting'
  | 'finished';

/**
 * Acoustic/MIDI observation frame fed into `ScoreFollowerEngine.stepFrame()`.
 * Can come from the live DSP pipeline (FFT Chroma + MPM), a synthetic PCM test
 * harness, or a connected Web MIDI device.
 */
export interface FollowerObservationFrame {
  /** Frame timestamp in seconds (monotonic). */
  timeSec: number;
  /** RMS signal energy (0..1). */
  rms: number;
  /**
   * Monophonic fundamental pitch estimate (fractional MIDI, e.g. 69.2),
   * or `null` when unvoiced / polyphonic / unclear.
   */
  pitchMidiFloat?: number | null;
  /** Periodicity clarity of `pitchMidiFloat` in `0..1`. */
  pitchClarity?: number;
  /** L2-normalized 12-bin Chroma vector for the frame. */
  chroma?: Float32Array;
  /**
   * L2-normalized 12-bin Onset-Diff Chroma (positive spectral flux per pitch class),
   * isolating newly struck notes from sustain-pedal resonance.
   */
  onsetChroma?: Float32Array;
  /** Spectral flux / onset strength in `0..1` (spikes on bow change or hammer attack). */
  onsetStrength?: number;
  /** Optional exact MIDI notes active (when using Web MIDI input fast-path). */
  activeMidis?: number[];
}

export interface ScoreFollowerOptions {
  instrumentProfile?: FollowerInstrumentProfile;
  /** Minimum RMS to consider a frame voiced / active. Default: `0.012`. */
  silenceRmsThreshold?: number;
  /** Number of steps behind the current anchor to keep in the active window. Default: `4`. */
  windowBackSteps?: number;
  /** Number of steps ahead of the current anchor to evaluate in the active window. Default: `10`. */
  windowForwardSteps?: number;
}

export interface FollowerPositionState {
  status: FollowerStatus;
  /** Current best `stepIndex` in `CompiledFollowerScore.steps`. */
  stepIndex: number;
  /** 0-based `measureIndex` in the Score model. */
  measureIndex: number;
  /** Index into `playbackSequence` (distinguishes 1st vs 2nd repeat pass). */
  sequenceIndex: number;
  /** Current position within `measureIndex`, in quarter notes from the barline. */
  onsetQuarters: number;
  /** Smoothly interpolated fractional quarter-note position within `measureIndex`. */
  interpolatedQuarters: number;
  /** Cumulative quarter notes from the start of the compiled score. */
  cumulativeQuarters: number;
  /** Alignment confidence in `0..1`. */
  confidence: number;
  /** Live estimated tempo in quarter-note BPM. */
  estimatedBpm: number;
}

const DEFAULT_BACK_STEPS = 4;
const DEFAULT_FORWARD_STEPS = 10;
const DEFAULT_SILENCE_RMS = 0.012;

/**
 * Computes the pitch match score in `[0, 1]` between a fractional MIDI reading
 * and a list of expected MIDI notes.
 *
 * Allows a vibrato / intonation tolerance of ~45 cents around the target pitch,
 * and gives partial credit (0.35) to octave harmonics if MPM locked onto the 2nd harmonic.
 */
export function scoreMonophonicPitch(
  pitchMidiFloat: number,
  expectedMidis: readonly number[],
): number {
  if (expectedMidis.length === 0) return 0;

  let bestScore = 0;

  for (let i = 0; i < expectedMidis.length; i++) {
    const target = expectedMidis[i];
    const diffSemitones = Math.abs(pitchMidiFloat - target);

    if (diffSemitones <= 0.45) {
      // Within ±45 cents: full match with smooth Gaussian roll-off
      const score = Math.exp(-(diffSemitones * diffSemitones) / (2 * 0.28 * 0.28));
      if (score > bestScore) bestScore = score;
    } else if (diffSemitones <= 1.15) {
      // Half-step grace tolerance (e.g. slight intonation slip)
      const score = 0.25 * Math.exp(-((diffSemitones - 0.45) * (diffSemitones - 0.45)) / 0.25);
      if (score > bestScore) bestScore = score;
    } else if (Math.abs(diffSemitones - 12) <= 0.4) {
      // Octave harmonic error fallback
      if (0.35 > bestScore) bestScore = 0.35;
    }
  }

  return bestScore;
}

/**
 * Computes how well an observation frame matches a specific `FollowerStep` in `[0, 1]`.
 */
export function computeStepEmissionSimilarity(
  frame: FollowerObservationFrame,
  step: FollowerStep,
  instrumentProfile: FollowerInstrumentProfile,
  hearAccompaniment: boolean,
  silenceThreshold: number,
): number {
  const isSilentFrame =
    frame.rms < silenceThreshold && (!frame.activeMidis || frame.activeMidis.length === 0);

  // 1. Handle Rest steps
  if (step.isRest) {
    if (hearAccompaniment && step.hasAccompanimentNotes) {
      // Violinist is resting, but pianist is playing in the room!
      if (isSilentFrame) return 0.2;
      if (frame.chroma) {
        return chromaCosineSimilarity(frame.chroma, step.combinedChroma);
      }
      return 0.4;
    }
    // Pure silence expected
    return isSilentFrame ? 0.85 : 0.12;
  }

  // Step expects notes, but frame is silent
  if (isSilentFrame) {
    return 0.08;
  }

  // 2. Web MIDI Fast-Path (if activeMidis is provided)
  if (frame.activeMidis && frame.activeMidis.length > 0) {
    const expected = step.soundingMidis;
    let hits = 0;

    for (const m of frame.activeMidis) {
      if (expected.includes(m)) hits++;
    }

    const recall = hits / expected.length;
    const precision = hits / frame.activeMidis.length;
    return recall * 0.65 + precision * 0.35;
  }

  // 3. Acoustic Matching based on Instrument Profile
  const targetChroma = hearAccompaniment ? step.combinedChroma : step.primaryChroma;
  const chromaSim = frame.chroma ? chromaCosineSimilarity(frame.chroma, targetChroma) : 0;

  const onsetChromaSim =
    frame.onsetChroma && step.attackedMidis.length > 0
      ? chromaCosineSimilarity(frame.onsetChroma, step.primaryChroma)
      : chromaSim;

  if (instrumentProfile === 'violin') {
    const isMonophonicStep = step.soundingMidis.length === 1;
    const hasCleanPitch =
      frame.pitchMidiFloat != null &&
      Number.isFinite(frame.pitchMidiFloat) &&
      (frame.pitchClarity ?? 0) >= 0.65;

    if (hasCleanPitch && isMonophonicStep && !hearAccompaniment) {
      const mpmScore = scoreMonophonicPitch(frame.pitchMidiFloat!, step.soundingMidis);
      return frame.chroma ? 0.75 * mpmScore + 0.25 * chromaSim : mpmScore;
    }

    if (hasCleanPitch) {
      // Double-stop or accompaniment present: blend MPM melody match with polyphonic chroma
      const mpmScore = scoreMonophonicPitch(frame.pitchMidiFloat!, step.soundingMidis);
      return 0.55 * mpmScore + 0.45 * chromaSim;
    }

    // Fallback to chroma when MPM clarity is low (e.g., triple-stop chord or heavy accompaniment)
    return chromaSim;
  }

  if (instrumentProfile === 'piano') {
    // Piano relies on full harmonic chroma + onset-diff chroma on new attacks
    if (frame.onsetChroma && (frame.onsetStrength ?? 0) > 0.25 && step.attackedMidis.length > 0) {
      return 0.55 * chromaSim + 0.45 * onsetChromaSim;
    }
    return chromaSim;
  }

  // Generic profile: blend MPM (if available) and Chroma
  if (frame.pitchMidiFloat != null && (frame.pitchClarity ?? 0) >= 0.7) {
    const mpmScore = scoreMonophonicPitch(frame.pitchMidiFloat, step.soundingMidis);
    return frame.chroma ? 0.5 * mpmScore + 0.5 * chromaSim : mpmScore;
  }
  return chromaSim;
}

interface RecentNoteNgramEntry {
  midi: number;
  timeSec: number;
}

const MAX_NGRAM_BUFFER = 8;
const LOST_CONFIDENCE_THRESHOLD = 0.45;
const LOST_DURATION_SEC = 1.0;

/**
 * Real-time Online Time Warping (OLTW) / Forward Viterbi Score Follower Engine.
 *
 * Tracks a live performer's position through a `CompiledFollowerScore`, handling
 * rubato ($\pm 40\%$ tempo changes), wrong notes, skipped notes, multi-measure rests,
 * repeat barlines (with spontaneous repeat-branch detection), and global N-gram jump recovery.
 */
export class ScoreFollowerEngine {
  private readonly compiled: CompiledFollowerScore;
  private readonly instrumentProfile: FollowerInstrumentProfile;
  private readonly silenceRmsThreshold: number;
  private readonly windowBackSteps: number;
  private readonly windowForwardSteps: number;

  /** Log-probability / activation beliefs over `compiled.steps`. */
  private beliefs: Float64Array;
  private nextBeliefs: Float64Array;
  /** How long (in seconds) each step has been the active hypothesis along its path. */
  private stepDurationsSec: Float64Array;
  private nextStepDurationsSec: Float64Array;

  /**
   * Alternative jump targets from step `j` (e.g. if the player spontaneously skips a repeat
   * when `skipRepeats` is false, or spontaneously repeats a bar).
   */
  private readonly branchTargets = new Map<number, number[]>();

  private currentStepIndex = 0;
  private stepEnteredAtSec: number | null = null;
  private lastFrameTimeSec: number | null = null;
  private estimatedBpm: number;
  private status: FollowerStatus = 'waiting-for-start';
  private confidence = 0;
  private consecutiveStartMatches = 0;
  private timeInCurrentStepSec = 0;

  /** Ring buffer of recently detected distinct pitches for global jump recovery. */
  private recentNotes: RecentNoteNgramEntry[] = [];
  private lowConfidenceDurationSec = 0;
  private lastJumpRecoverySec = -10;
  /** Consecutive frames where rescue recovery agrees on the same forward step. */
  private rescueCandidateIdx = -1;
  private rescueCandidateFrames = 0;

  constructor(compiled: CompiledFollowerScore, options: ScoreFollowerOptions = {}) {
    this.compiled = compiled;
    this.instrumentProfile = options.instrumentProfile ?? 'piano';
    this.silenceRmsThreshold = options.silenceRmsThreshold ?? DEFAULT_SILENCE_RMS;
    this.windowBackSteps = options.windowBackSteps ?? DEFAULT_BACK_STEPS;
    this.windowForwardSteps = options.windowForwardSteps ?? DEFAULT_FORWARD_STEPS;

    const n = Math.max(1, compiled.steps.length);
    this.beliefs = new Float64Array(n);
    this.nextBeliefs = new Float64Array(n);
    this.stepDurationsSec = new Float64Array(n);
    this.nextStepDurationsSec = new Float64Array(n);
    this.estimatedBpm = compiled.steps[0]?.tempoBpm ?? 120;

    this.buildBranchTargets();
    this.reset(0);
  }

  /**
   * Precomputes alternative repeat/skip branch transitions where `measureIndex` jumps
   * non-sequentially (e.g. at a repeat end barline, allow both the repeat jump and the
   * straight-on measure `mIdx + 1` in case the musician skips the repeat spontaneously).
   */
  private buildBranchTargets(): void {
    const steps = this.compiled.steps;

    for (let i = 0; i < steps.length - 1; i++) {
      const curM = steps[i].measureIndex;
      const nextM = steps[i + 1].measureIndex;

      if (nextM !== curM && nextM !== curM + 1) {
        // `i -> i + 1` is a repeat jump (e.g. Bar 1 -> Bar 0).
        // Find where `curM + 1` (or `curM + 2` after a 1st ending) appears later in `steps`
        // so we can also evaluate the "player skipped the repeat" hypothesis!
        const targets: number[] = [];

        for (let k = i + 2; k < steps.length; k++) {
          if (
            (steps[k].measureIndex === curM + 1 || steps[k].measureIndex === curM + 2) &&
            Math.abs(steps[k].onsetQuarters) < 1e-3
          ) {
            targets.push(k);
            break;
          }
        }
        if (targets.length > 0) {
          this.branchTargets.set(i, targets);
        }
      }
    }
  }

  /** Resets or re-anchors the follower to a specific `stepIndex`. */
  reset(stepIndex = 0): void {
    const clamped = Math.max(0, Math.min(this.compiled.steps.length - 1, stepIndex));
    this.currentStepIndex = clamped;
    this.stepEnteredAtSec = null;
    this.lastFrameTimeSec = null;
    this.timeInCurrentStepSec = 0;
    this.consecutiveStartMatches = 0;
    this.status = 'waiting-for-start';
    this.confidence = 0;
    this.estimatedBpm = this.compiled.steps[clamped]?.tempoBpm ?? 120;

    this.beliefs.fill(0);
    this.stepDurationsSec.fill(0);
    this.recentNotes = [];
    this.lowConfidenceDurationSec = 0;
    this.lastJumpRecoverySec = -10;
    this.rescueCandidateIdx = -1;
    this.rescueCandidateFrames = 0;
    if (this.compiled.steps.length > 0) {
      this.beliefs[clamped] = 1.0;
    }
  }

  /** Re-anchors the follower to the beginning of a given `measureIndex`. */
  seekToMeasure(measureIndex: number): void {
    const targetStep = this.compiled.firstStepByMeasure.get(measureIndex);

    if (targetStep !== undefined) {
      this.reset(targetStep);
    }
  }

  /**
   * Immediately exits `'waiting-for-start'` and begins rolling/coasting from `currentStepIndex`
   * at the score's tempo (e.g. so a performer whose part begins with multi-measure rests can
   * count through Bars 1..N at tempo before their entrance).
   */
  startFromCurrentStep(): FollowerPositionState {
    const steps = this.compiled.steps;
    if (steps.length === 0) return this.getState();

    const curStep = steps[this.currentStepIndex];
    this.stepEnteredAtSec = this.lastFrameTimeSec;
    this.timeInCurrentStepSec = 0;
    this.status = curStep.isRest ? 'coasting' : 'tracking';
    this.confidence = curStep.isRest ? 0.8 : 0.9;
    this.beliefs.fill(0);
    this.stepDurationsSec.fill(0);
    this.beliefs[this.currentStepIndex] = 1.0;
    return this.getState();
  }

  /** Returns the compiled follower score. */
  getCompiledScore(): CompiledFollowerScore {
    return this.compiled;
  }

  /** Returns the current tracked position state. */
  getState(): FollowerPositionState {
    const steps = this.compiled.steps;

    if (steps.length === 0) {
      return {
        status: 'finished',
        stepIndex: 0,
        measureIndex: 0,
        sequenceIndex: 0,
        onsetQuarters: 0,
        interpolatedQuarters: 0,
        cumulativeQuarters: 0,
        confidence: 0,
        estimatedBpm: 120,
      };
    }

    const step = steps[this.currentStepIndex];
    const expectedStepSec = (step.durationQuarters * 60) / Math.max(20, this.estimatedBpm);
    const progressInStep =
      this.status === 'waiting-for-start'
        ? 0
        : Math.max(0, Math.min(0.98, this.timeInCurrentStepSec / Math.max(0.05, expectedStepSec)));

    const interpolatedQuarters = step.onsetQuarters + progressInStep * step.durationQuarters;

    return {
      status: this.status,
      stepIndex: this.currentStepIndex,
      measureIndex: step.measureIndex,
      sequenceIndex: step.sequenceIndex,
      onsetQuarters: step.onsetQuarters,
      interpolatedQuarters,
      cumulativeQuarters: step.cumulativeQuarters + progressInStep * step.durationQuarters,
      confidence: this.confidence,
      estimatedBpm: this.estimatedBpm,
    };
  }

  /**
   * Processes one audio/MIDI observation frame and updates the score position.
   */
  stepFrame(frame: FollowerObservationFrame): FollowerPositionState {
    const steps = this.compiled.steps;
    if (steps.length === 0) return this.getState();

    const dtSec =
      this.lastFrameTimeSec !== null
        ? Math.max(0.001, Math.min(0.5, frame.timeSec - this.lastFrameTimeSec))
        : 0.03;
    this.lastFrameTimeSec = frame.timeSec;

    const isVoiced =
      frame.rms >= this.silenceRmsThreshold ||
      (frame.activeMidis !== undefined && frame.activeMidis.length > 0);

    // ---- 1. "Waiting for first note" Armed State -------------------------
    if (this.status === 'waiting-for-start') {
      // Find the first non-rest step at or near currentStepIndex (or accompaniment step)
      let firstPlayableIdx = this.currentStepIndex;

      while (
        firstPlayableIdx < steps.length - 1 &&
        steps[firstPlayableIdx].isRest &&
        !(this.compiled.hearAccompaniment && steps[firstPlayableIdx].hasAccompanimentNotes)
      ) {
        firstPlayableIdx++;
      }

      if (!isVoiced) {
        this.consecutiveStartMatches = 0;
        return this.getState();
      }

      // Check similarity against the first playable step (or the one immediately following it)
      const sim0 = computeStepEmissionSimilarity(
        frame,
        steps[firstPlayableIdx],
        this.instrumentProfile,
        this.compiled.hearAccompaniment,
        this.silenceRmsThreshold,
      );
      const sim1 =
        firstPlayableIdx + 1 < steps.length
          ? computeStepEmissionSimilarity(
              frame,
              steps[firstPlayableIdx + 1],
              this.instrumentProfile,
              this.compiled.hearAccompaniment,
              this.silenceRmsThreshold,
            )
          : 0;

      const bestStartSim = Math.max(sim0, sim1 * 0.9);

      if (bestStartSim >= 0.45) {
        this.consecutiveStartMatches++;
        if (this.consecutiveStartMatches >= 2 || (frame.activeMidis?.length ?? 0) > 0) {
          this.currentStepIndex = sim1 > sim0 + 0.15 ? firstPlayableIdx + 1 : firstPlayableIdx;
          this.stepEnteredAtSec = frame.timeSec - dtSec;
          this.timeInCurrentStepSec = dtSec;
          this.status = 'tracking';
          this.confidence = Math.min(1, bestStartSim);
          this.beliefs.fill(0);
          this.stepDurationsSec.fill(0);
          this.beliefs[this.currentStepIndex] = 1.0;
          this.stepDurationsSec[this.currentStepIndex] = dtSec;
        }
      } else {
        this.consecutiveStartMatches = Math.max(0, this.consecutiveStartMatches - 1);
      }

      return this.getState();
    }

    // ---- 2. Active Windowed OLTW / Forward HMM Update --------------------
    this.timeInCurrentStepSec += dtSec;

    const winStart = Math.max(0, this.currentStepIndex - this.windowBackSteps);
    const winEnd = Math.min(steps.length - 1, this.currentStepIndex + this.windowForwardSteps);

    this.nextBeliefs.fill(0);
    this.nextStepDurationsSec.fill(0);
    const onsetBoost = Math.min(1, (frame.onsetStrength ?? 0) * 1.4);

    for (let j = winStart; j <= winEnd; j++) {
      const prevBelief = this.beliefs[j];
      if (prevBelief <= 1e-6) continue;

      const stepJ = steps[j];
      const expectedDurSec = (stepJ.durationQuarters * 60) / Math.max(25, this.estimatedBpm);
      const timeInStateJ = this.stepDurationsSec[j] + dtSec;
      const timeRatio = timeInStateJ / Math.max(0.06, expectedDurSec);

      // Gate forward transitions so a candidate state cannot immediately cascade to j+1 -> j+2
      // in a single frame without having spent plausible time in state j (unless onset is strong).
      const advanceReadiness =
        timeRatio < 0.28
          ? 0.08 + 0.15 * onsetBoost
          : Math.max(0.15, Math.min(1.25, Math.pow(timeRatio, 0.85)));

      const simJ = computeStepEmissionSimilarity(
        frame,
        stepJ,
        this.instrumentProfile,
        this.compiled.hearAccompaniment,
        this.silenceRmsThreshold,
      );

      // Stay in state j — keep stay probability high while the performer is still matching state j
      // (essential during ritardando / slowing so the follower doesn't race ahead).
      const pStay =
        timeRatio < 0.85
          ? 0.94
          : timeRatio < 1.35
            ? 0.84
            : simJ >= 0.65
              ? Math.max(0.72, 0.84 - (timeRatio - 1.35) * 0.12)
              : Math.max(0.45, 0.82 - (timeRatio - 1.35) * 0.35);

      if (pStay * prevBelief > this.nextBeliefs[j]) {
        this.nextBeliefs[j] = pStay * prevBelief;
        this.nextStepDurationsSec[j] = timeInStateJ;
      }

      // Only allow state j to spawn forward transitions once it has been inhabited for at least
      // 35% of its expected duration (or 25% if there is an acoustic onset). For solo rests,
      // wait until 95% of the rest duration has elapsed so background noise doesn't skip rests early.
      const isSoloRestJ =
        stepJ.isRest && !(this.compiled.hearAccompaniment && stepJ.hasAccompanimentNotes);
      const canBranchForward = isSoloRestJ
        ? timeRatio >= 0.95
        : timeRatio >= (onsetBoost > 0.4 ? 0.25 : 0.38);

      // Step to j + 1
      if (canBranchForward && j + 1 <= winEnd) {
        const nextStep = steps[j + 1];
        const pitchChanged = !samePitchSet(stepJ.soundingMidis, nextStep.soundingMidis);
        const samePitchGate = pitchChanged
          ? 1.0
          : Math.max(onsetBoost, timeRatio > 0.75 ? 0.9 : 0.25);

        // When the current frame strongly matches state j (simJ >= 0.72) and timeRatio < 0.75,
        // suppress premature forward jumps to harmonic relatives (like G4 -> D5 or E5).
        const matchHoldFactor = simJ >= 0.72 && timeRatio < 0.75 && onsetBoost < 0.4 ? 0.3 : 1.0;

        const pStep1 =
          (0.62 + 0.28 * onsetBoost) * advanceReadiness * samePitchGate * matchHoldFactor;

        const cand1 = prevBelief * pStep1;

        if (cand1 > this.nextBeliefs[j + 1]) {
          this.nextBeliefs[j + 1] = cand1;
          this.nextStepDurationsSec[j + 1] = dtSec;
        }
      }

      // Skip 1 step to j + 2 (handles a dropped note in a fast run or chord roll).
      if (
        canBranchForward &&
        j + 2 <= winEnd &&
        (timeRatio >= 0.85 || (timeRatio >= 0.55 && simJ < 0.45))
      ) {
        const pStep2 = (0.18 + 0.12 * onsetBoost) * advanceReadiness;
        const cand2 = prevBelief * pStep2;

        if (cand2 > this.nextBeliefs[j + 2]) {
          this.nextBeliefs[j + 2] = cand2;
          this.nextStepDurationsSec[j + 2] = dtSec;
        }
      }

      // Skip 2 steps to j + 3 (handles 2 dropped notes — conservative so wrong notes don't jump ahead).
      if (canBranchForward && j + 3 <= winEnd && timeRatio >= 1.1 && simJ < 0.38) {
        const pStep3 = (0.08 + 0.06 * onsetBoost) * advanceReadiness;
        const cand3 = prevBelief * pStep3;

        if (cand3 > this.nextBeliefs[j + 3]) {
          this.nextBeliefs[j + 3] = cand3;
          this.nextStepDurationsSec[j + 3] = dtSec;
        }
      }

      // Spontaneous Repeat / Skip Branching (Milestone 4.2):
      // If step j is at a repeat boundary with an alternative branch target `bIdx`,
      // evaluate the branch so if the musician skips a repeat spontaneously, we follow!
      const altBranches = this.branchTargets.get(j);

      if (canBranchForward && altBranches) {
        for (const bIdx of altBranches) {
          const pBranch = (0.45 + 0.25 * onsetBoost) * advanceReadiness;
          const candB = prevBelief * pBranch;

          if (candB > this.nextBeliefs[bIdx]) {
            this.nextBeliefs[bIdx] = candB;
            this.nextStepDurationsSec[bIdx] = dtSec;
          }
        }
      }
    }

    // ---- 3. Multiply by Observation Likelihood ---------------------------
    let maxBelief = 0;
    let bestIdx = this.currentStepIndex;

    // Collect all candidate indices (the local window + any active repeat branch targets)
    const activeCandidates: number[] = [];

    for (let j = winStart; j <= winEnd; j++) {
      activeCandidates.push(j);
      const branches = this.branchTargets.get(j);

      if (branches) {
        for (const bIdx of branches) {
          if (bIdx < winStart || bIdx > winEnd) {
            activeCandidates.push(bIdx);
          }
        }
      }
    }

    for (const j of activeCandidates) {
      if (this.nextBeliefs[j] <= 1e-6) continue;

      const sim = computeStepEmissionSimilarity(
        frame,
        steps[j],
        this.instrumentProfile,
        this.compiled.hearAccompaniment,
        this.silenceRmsThreshold,
      );

      // Floor emission likelihood at 0.12 so a single wrong note doesn't zero out the true path,
      // while sharpening clean matches (`sim^1.8`) so the true fundamental beats overtone overlap.
      const emission = 0.12 + 0.88 * Math.pow(Math.max(0, sim), 1.8);

      // Mild proximity prior favoring monotonic forward progress near currentStepIndex
      const isAltBranch = j < winStart || j > winEnd;
      const dist = isAltBranch ? 1 : j - this.currentStepIndex;
      const distPrior =
        dist < 0
          ? Math.exp(dist * 0.45) // discourage jumping backward
          : Math.exp(-dist * 0.08);

      const post = this.nextBeliefs[j] * emission * distPrior;
      this.nextBeliefs[j] = post;

      if (post > maxBelief) {
        maxBelief = post;
        bestIdx = j;
      }
    }

    // Normalize beliefs in window and commit per-state durations
    this.beliefs.fill(0);
    if (maxBelief > 1e-9) {
      for (const j of activeCandidates) {
        this.beliefs[j] = this.nextBeliefs[j] / maxBelief;
        this.stepDurationsSec[j] = this.nextStepDurationsSec[j];
      }
    } else {
      this.beliefs[this.currentStepIndex] = 1.0;
      this.stepDurationsSec[this.currentStepIndex] = this.timeInCurrentStepSec;
    }

    // ---- 4. Inertial Coasting during Rests or Low Confidence -------------
    const curStep = steps[this.currentStepIndex];
    const expectedCurSec = (curStep.durationQuarters * 60) / Math.max(25, this.estimatedBpm);

    if (this.timeInCurrentStepSec >= expectedCurSec && this.currentStepIndex + 1 < steps.length) {
      const isSoloRest =
        curStep.isRest && !(this.compiled.hearAccompaniment && curStep.hasAccompanimentNotes);
      const curSim = computeStepEmissionSimilarity(
        frame,
        curStep,
        this.instrumentProfile,
        this.compiled.hearAccompaniment,
        this.silenceRmsThreshold,
      );

      // Coast forward by 1 step when either:
      // (a) we are in a solo rest once its duration has elapsed (unless sustained voiced notes are triggering N-gram jump recovery), OR
      // (b) we are in a pitched step and the performer played a wrong note (`curSim < 0.45`) and the next step matches or is due.
      if (
        (isSoloRest && (!isVoiced || this.lowConfidenceDurationSec < LOST_DURATION_SEC * 0.8)) ||
        (!curStep.isRest && bestIdx === this.currentStepIndex && curSim < 0.45)
      ) {
        bestIdx = this.currentStepIndex + 1;
        this.beliefs[bestIdx] = Math.max(this.beliefs[bestIdx], 0.9);
        this.stepDurationsSec[bestIdx] = dtSec;
      }
    }

    // ---- 4.5. Multi-Frame Recovery when Stranded -------------------------
    // If the current winning hypothesis `bestIdx` has poor similarity (`< 0.55`) and a nearby
    // forward state `k` in `[currentStepIndex + 1 .. currentStepIndex + 3]` has a much stronger
    // acoustic match (`simK >= 0.78` and at least `0.22` higher than `winningSim`), snap forward.
    const winningSim = computeStepEmissionSimilarity(
      frame,
      steps[bestIdx],
      this.instrumentProfile,
      this.compiled.hearAccompaniment,
      this.silenceRmsThreshold,
    );

    if (winningSim < 0.55 && isVoiced && this.timeInCurrentStepSec >= expectedCurSec * 0.45) {
      let bestRescueIdx = -1;
      let bestRescueScore = Math.max(0.78, winningSim + 0.22);

      for (
        let k = this.currentStepIndex + 1;
        k <= Math.min(winEnd, this.currentStepIndex + 3);
        k++
      ) {
        if (steps[k].isRest) continue;
        const simK = computeStepEmissionSimilarity(
          frame,
          steps[k],
          this.instrumentProfile,
          this.compiled.hearAccompaniment,
          this.silenceRmsThreshold,
        );
        const weighted = simK - (k - this.currentStepIndex - 1) * 0.05;

        if (weighted > bestRescueScore) {
          bestRescueScore = weighted;
          bestRescueIdx = k;
        }
      }

      if (bestRescueIdx !== -1) {
        if (bestRescueIdx === this.rescueCandidateIdx) {
          this.rescueCandidateFrames++;
        } else {
          this.rescueCandidateIdx = bestRescueIdx;
          this.rescueCandidateFrames = 1;
        }
        if (this.rescueCandidateFrames >= 3) {
          bestIdx = bestRescueIdx;
          this.beliefs[bestIdx] = 1.0;
          this.stepDurationsSec[bestIdx] = dtSec;
          this.rescueCandidateIdx = -1;
          this.rescueCandidateFrames = 0;
        }
      } else {
        this.rescueCandidateIdx = -1;
        this.rescueCandidateFrames = 0;
      }
    } else {
      this.rescueCandidateIdx = -1;
      this.rescueCandidateFrames = 0;
    }

    // ---- 5. Commit Step Transition & Update Tempo Tracker ----------------
    const bestSim = computeStepEmissionSimilarity(
      frame,
      steps[bestIdx],
      this.instrumentProfile,
      this.compiled.hearAccompaniment,
      this.silenceRmsThreshold,
    );

    if (bestIdx !== this.currentStepIndex) {
      const stepsAdvanced = bestIdx - this.currentStepIndex;

      // Update live tempo estimate (alpha-beta filter) only on clean sequential 1-step advances
      // so multi-step wrong-note or pedal skips never poison estimatedBpm.
      if (
        stepsAdvanced === 1 &&
        this.stepEnteredAtSec !== null &&
        bestSim >= 0.6 &&
        !curStep.isRest
      ) {
        let quartersAdvanced = 0;

        for (let s = this.currentStepIndex; s < bestIdx; s++) {
          quartersAdvanced += steps[s].durationQuarters;
        }

        const elapsedSec = Math.max(0.04, frame.timeSec - this.stepEnteredAtSec);
        const instantBpm = (quartersAdvanced * 60) / elapsedSec;
        const writtenBpm = steps[bestIdx].tempoBpm;

        // Clamp instantaneous BPM to plausible human rubato bounds (0.4x .. 2.2x written tempo)
        if (instantBpm >= writtenBpm * 0.4 && instantBpm <= writtenBpm * 2.2) {
          this.estimatedBpm = 0.78 * this.estimatedBpm + 0.22 * instantBpm;
        }
      }

      this.currentStepIndex = bestIdx;
      this.stepEnteredAtSec = frame.timeSec;
      this.timeInCurrentStepSec = 0;
    }

    // Update confidence & status
    this.confidence = 0.7 * this.confidence + 0.3 * bestSim;

    // ---- 6. Global N-Gram Jump Recovery (Milestone 4.1) ------------------
    // Record detected monophonic/dominant pitch into the recent N-gram ring buffer
    const detectedMidi =
      frame.activeMidis && frame.activeMidis.length > 0
        ? frame.activeMidis[0]
        : frame.pitchMidiFloat != null && (frame.pitchClarity ?? 0) >= 0.72
          ? Math.round(frame.pitchMidiFloat)
          : null;

    if (detectedMidi !== null) {
      const lastEntry = this.recentNotes[this.recentNotes.length - 1];

      if (!lastEntry || lastEntry.midi !== detectedMidi) {
        this.recentNotes.push({ midi: detectedMidi, timeSec: frame.timeSec });
        if (this.recentNotes.length > MAX_NGRAM_BUFFER) {
          this.recentNotes.shift();
        }
      }
    }

    // Compare frame against the near-neighborhood `[currentStepIndex .. currentStepIndex + 1]`
    // so a jump far ahead or behind doesn't masquerade as a valid local match.
    const localSim0 = computeStepEmissionSimilarity(
      frame,
      steps[this.currentStepIndex],
      this.instrumentProfile,
      this.compiled.hearAccompaniment,
      this.silenceRmsThreshold,
    );
    const localSim1 =
      this.currentStepIndex + 1 < steps.length
        ? computeStepEmissionSimilarity(
            frame,
            steps[this.currentStepIndex + 1],
            this.instrumentProfile,
            this.compiled.hearAccompaniment,
            this.silenceRmsThreshold,
          )
        : 0;
    const localMatchSim = Math.max(localSim0, localSim1);

    if (localMatchSim < LOST_CONFIDENCE_THRESHOLD && isVoiced) {
      this.lowConfidenceDurationSec += dtSec;
    } else if (localMatchSim >= 0.6) {
      this.lowConfidenceDurationSec = 0;
    }

    if (
      this.lowConfidenceDurationSec >= LOST_DURATION_SEC &&
      this.recentNotes.length >= 4 &&
      frame.timeSec - this.lastJumpRecoverySec >= 1.5
    ) {
      const jumpedStep = this.findGlobalNgramMatch();

      if (jumpedStep !== null && Math.abs(jumpedStep - this.currentStepIndex) > 2) {
        this.currentStepIndex = jumpedStep;
        this.stepEnteredAtSec = frame.timeSec;
        this.timeInCurrentStepSec = 0;
        this.lowConfidenceDurationSec = 0;
        this.lastJumpRecoverySec = frame.timeSec;
        this.confidence = 0.65;
        this.beliefs.fill(0);
        this.stepDurationsSec.fill(0);
        this.beliefs[jumpedStep] = 1.0;
        this.stepDurationsSec[jumpedStep] = dtSec;
      }
    }

    const activeStep = steps[this.currentStepIndex];

    if (this.currentStepIndex >= steps.length - 1 && this.timeInCurrentStepSec >= expectedCurSec) {
      this.status = 'finished';
    } else if (
      activeStep.isRest &&
      this.compiled.hearAccompaniment &&
      activeStep.hasAccompanimentNotes
    ) {
      this.status = 'tracking-accompaniment';
    } else if (activeStep.isRest || this.confidence < 0.32) {
      this.status = 'coasting';
    } else {
      this.status = 'tracking';
    }

    return this.getState();
  }

  /**
   * Searches across `compiled.steps` for a sequence of non-rest steps whose pitches
   * match the last 4 detected notes in `this.recentNotes`. Returns the index of the
   * final step of the matched N-gram, or `null` if no unambiguous match is found.
   */
  private findGlobalNgramMatch(): number | null {
    const ngramLen = 4;
    if (this.recentNotes.length < ngramLen) return null;
    const targetMidis = this.recentNotes.slice(-ngramLen).map((n) => n.midi);
    const steps = this.compiled.steps;

    let bestEndStep = -1;
    let bestProximityDist = Infinity;
    let matchCount = 0;

    for (let i = 0; i <= steps.length - ngramLen; i++) {
      let matched = true;
      let cursor = i;

      for (let k = 0; k < ngramLen; k++) {
        if (steps[cursor]?.isRest) {
          matched = false;
          break;
        }
        if (cursor >= steps.length) {
          matched = false;
          break;
        }
        if (!steps[cursor].soundingMidis.includes(targetMidis[k])) {
          matched = false;
          break;
        }
        if (k < ngramLen - 1) cursor++;
      }

      if (matched) {
        matchCount++;
        const dist = Math.abs(cursor - this.currentStepIndex);

        if (dist < bestProximityDist) {
          bestProximityDist = dist;
          bestEndStep = cursor;
        }
      }
    }

    // Refuse far jumps on ambiguous repeating patterns (e.g. arpeggios appearing many times).
    if (matchCount > 1 && bestProximityDist > 16) return null;
    return bestEndStep >= 0 ? bestEndStep : null;
  }
}

function samePitchSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
