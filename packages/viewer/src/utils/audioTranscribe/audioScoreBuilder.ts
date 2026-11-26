/**
 * Unified Audio & Hum-to-Score Orchestrator (`@scorelabs/viewer`).
 *
 * Powers every audio transcription entry point in ScoreLabs:
 *   - Uploaded audio files (`.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`, `.webm`, <= 5 min)
 *   - Editor Hum-to-Score (`useHumTranscribe`)
 *   - Phone Hum Idea (`HumIdeaDialog`)
 *   - `/audio-to-sheet-music` landing page (file upload & live mic)
 */
import {
  calibrateSoloHcqtPosteriors,
  calibrateVocalPosteriors,
  runPianoAmt,
  runSoloHcqtAmt,
} from '../../../audio/transcribe/amtRuntime';
import {
  AudioDurationLimitError,
  MAX_AUDIO_DURATION_SEC,
  computeSpectralEnvelope,
  estimateConcertTuningSemitones,
  normalizeAudioPcm,
  resampleMonoPcm,
} from '../../../audio/transcribe/audioDsp';
import {
  AudioInstrumentMode,
  InstrumentProfileResult,
  profileAudioInstrument,
} from '../../../audio/transcribe/instrumentProfiler';
import {
  DecodedNoteEvent,
  DecodedPedalSpan,
  decodeBowedStringPosteriors,
  decodePianoPosteriors,
  decodeVocalHumPosteriors,
} from '../../../audio/transcribe/noteDecoder';
import { PRESET_INSTRUMENTS } from '../../../models/Instrument';
import { Measure } from '../../../models/Measure';
import { Note } from '../../../models/Note';
import { NoteSet } from '../../../models/NoteSet';
import { Part } from '../../../models/Part';
import { Score } from '../../../models/Score';
import { Staff } from '../../../models/Staff';
import { Clef, Duration, InstrumentPreset, TimeSignature } from '../../../models/types';
import { applyHumTranscriptionToScore } from '../humTranscription';
import { RecordedMidiNote, quantizeTwoHandPerformance } from '../midiQuantizer';
import {
  TranscribeStaffTarget,
  applyTranscriptionToScore,
  buildMeasureTimelineFrom,
  getBeatLengthQuarters,
  getMeasureLengthQuarters,
  writeQuantizedNotesToStaff,
} from '../transcribe';
import { BeatMapResult, estimateBeatAndMeter } from './beatAndMeterTracker';
import { splitPianoHandsViterbi } from './handSplitter';
import { estimateKeyFifths } from './keyAndSpelling';

export type TranscriptionProgressStage = 'decoding' | 'profiling' | 'detecting_notes' | 'engraving';

export interface TranscribeAudioOptions {
  title?: string;
  instrumentMode?: AudioInstrumentMode;
  language?: string;
  maxDurationSec?: number;
  finestSubdivision?: 0.5 | 0.25 | 0.125;
  allowTriplets?: boolean;
  /** Known tempo when recorded against a metronome click (e.g. Editor Hum-to-Score). */
  knownBpm?: number;
  knownTimeSignature?: TimeSignature;
  knownKeyFifths?: number;
  clickAligned?: boolean;
  onProgress?: (stage: TranscriptionProgressStage, progress: number) => void;
}

export interface MeasureAudioSpan {
  measureIndex: number;
  startSec: number;
  endSec: number;
  confidence: number;
}

export interface AudioTranscriptionResult {
  score: Score;
  acousticNotes: DecodedNoteEvent[];
  pedalSpans: DecodedPedalSpan[];
  profile: InstrumentProfileResult;
  beatMap: BeatMapResult;
  /** Per-bar confidence in 0..1 (compatible with `ImportReviewBar`). */
  measureConfidence: number[];
  /** Exact `[startSec, endSec]` slice in the original audio for every bar! */
  measureAudioSpans: MeasureAudioSpan[];
}

const CANONICAL_QUARTER_MS = 500; // 120 BPM canonical grid clock

function makeBlankMeasure(fifths: number): Measure {
  return new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], { fifths });
}

/**
 * Stage B (Engraving): Converts decoded note events + instrument profile into a
 * multi-voice / grand-staff `Score` with per-bar confidence and audio-sync spans.
 * Also directly callable by `--mode=engraving-oracle` in the eval benchmark!
 */
export function engraveDecodedNotesToScore(
  notes: DecodedNoteEvent[],
  totalDurationSec: number,
  profile: InstrumentProfileResult,
  pedalSpans: DecodedPedalSpan[] = [],
  env?: ReturnType<typeof computeSpectralEnvelope>,
  options: TranscribeAudioOptions = {},
): AudioTranscriptionResult {
  const title = options.title || 'Transcribed Score';
  const allowTriplets = options.allowTriplets ?? true;

  const beatMap = estimateBeatAndMeter(notes, totalDurationSec, env, {
    knownBpm: options.knownBpm,
    knownTimeSignature: options.knownTimeSignature,
    clickAligned: options.clickAligned,
  });

  const barLenQ = getMeasureLengthQuarters(beatMap.timeSignature);
  const baseInst = PRESET_INSTRUMENTS[profile.preset] ?? PRESET_INSTRUMENTS[InstrumentPreset.Piano];
  const inst = baseInst.withLanguage(options.language || 'en');

  if (notes.length === 0) {
    const staves =
      profile.staves === 2
        ? [
            new Staff(Clef.Treble, [makeBlankMeasure(0)]),
            new Staff(Clef.Bass, [makeBlankMeasure(0)]),
          ]
        : [new Staff(profile.clef, [makeBlankMeasure(0)])];
    const part = new Part(inst.name, staves, '', inst);
    const emptyScore = new Score(
      title,
      '',
      { fifths: options.knownKeyFifths ?? 0 },
      [part],
      beatMap.bpm,
    ).setInitialTimeSignature(beatMap.timeSignature) as Score;

    return {
      score: emptyScore,
      acousticNotes: [],
      pedalSpans,
      profile,
      beatMap,
      measureConfidence: [1],
      measureAudioSpans: [
        { measureIndex: 0, startSec: 0, endSec: totalDurationSec, confidence: 1 },
      ],
    };
  }

  // Map real note times onto beat-warped quarter-note coordinates from the opening beat
  const rawQuarters = notes.map((n) => {
    const qOn = beatMap.secToQuarter(n.onsetSec);
    const qOff = Math.max(qOn + 0.08, beatMap.secToQuarter(n.notationOffsetSec));
    return {
      note: n,
      qOn,
      qDur: qOff - qOn,
    };
  });

  const minQ = Math.min(...rawQuarters.map((r) => r.qOn));
  // Anchor bar 0 beat 0 to the nearest beat at or just before the first note
  // (unless clickAligned, where beat 0 is t=0 of the recording!)
  const originQuarter = options.clickAligned ? 0 : Math.max(0, Math.floor(minQ + 0.16));

  const shifted = rawQuarters.map((r) => ({
    midi: r.note.midi,
    velocity: r.note.velocity,
    confidence: r.note.confidence,
    onsetQuarter: Math.max(0, r.qOn - originQuarter),
    durationQuarter: r.qDur,
  }));

  const keyFifths =
    options.knownKeyFifths ?? estimateKeyFifths(shifted, Math.round(barLenQ)).fifths;

  // Build canonical 120-BPM template score so `getQuarterMs(template, 100) === 500`
  const templateStaves =
    profile.staves === 2
      ? [
          new Staff(Clef.Treble, [makeBlankMeasure(keyFifths)]),
          new Staff(Clef.Bass, [makeBlankMeasure(keyFifths)]),
        ]
      : [new Staff(profile.clef, [makeBlankMeasure(keyFifths)])];

  const templatePart = new Part(inst.name, templateStaves, '', inst);
  let workingScore = new Score(
    title,
    '',
    { fifths: keyFifths },
    [templatePart],
    120,
  ).setInitialTimeSignature(beatMap.timeSignature) as Score;

  const warpedMidiNotes: RecordedMidiNote[] = shifted.map((s) => ({
    midi: s.midi,
    velocity: s.velocity,
    startMs: s.onsetQuarter * CANONICAL_QUARTER_MS,
    endMs: (s.onsetQuarter + s.durationQuarter) * CANONICAL_QUARTER_MS,
  }));

  // Detect whether >=14% of non-simultaneous note intervals are ~0.125 quarters (e.g. half-time
  // Bach solo violin/cello 16ths or slow piano 32nds) so consecutive melody notes never collide on 0.25!
  let nonChordIois = 0;
  let subSixteenthIois = 0;
  let melodicSubSixteenths = 0;
  const sortedByQ = shifted.slice().sort((a, b) => a.onsetQuarter - b.onsetQuarter);

  for (let i = 1; i < sortedByQ.length; i++) {
    const dq = sortedByQ[i].onsetQuarter - sortedByQ[i - 1].onsetQuarter;
    const dMidi = Math.abs(sortedByQ[i].midi - sortedByQ[i - 1].midi);

    if (dq >= 0.06) {
      nonChordIois++;
      if (dq <= 0.175) {
        subSixteenthIois++;
        if (dq >= 0.085 && dMidi >= 1 && dMidi <= 3) melodicSubSixteenths++;
      }
    }
  }

  const hasDenseSubSixteenths =
    melodicSubSixteenths >= 10 || (nonChordIois >= 10 && subSixteenthIois / nonChordIois >= 0.13);

  const finestSubdivision =
    options.finestSubdivision ??
    ((profile.family === 'piano' && beatMap.bpm <= 78) ||
    (profile.family !== 'voice_hum' && hasDenseSubSixteenths)
      ? 0.125
      : 0.25);

  let handAmbiguity = 0;

  if (profile.staves === 2) {
    // Grand-Staff 2-Hand Piano: shared beat/triplet grid + Viterbi hand split + per-hand voices!
    const bars = buildMeasureTimelineFrom(workingScore, 0, 1, 4 * 512);
    const { rightHand, leftHand, tripletBeats } = quantizeTwoHandPerformance(
      warpedMidiNotes,
      {
        quarterMs: CANONICAL_QUARTER_MS,
        finestSubdivision,
        allowTriplets,
        preWarpedBeats: true,
        measureStarts: bars.map((b) => b.startQuarters),
        beats: bars.flatMap((span) => {
          const beat = getBeatLengthQuarters(workingScore.getTimeSignatureAt(span.measureIndex));
          const count = Math.max(1, Math.round(span.lengthQuarters / beat));
          return Array.from({ length: count }, (_, k) => span.startQuarters + k * beat);
        }),
      },
      (placedSliceNotes) => {
        const split = splitPianoHandsViterbi(placedSliceNotes);
        handAmbiguity = split.meanAmbiguity;
        return { rightHand: split.rightHand, leftHand: split.leftHand };
      },
    );

    const maxEndQ = Math.max(
      barLenQ,
      ...rightHand.map((n) => n.onset + n.duration),
      ...leftHand.map((n) => n.onset + n.duration),
    );
    workingScore = writeQuantizedNotesToStaff(
      workingScore,
      { partIndex: 0, staffIndex: 0 },
      rightHand,
      tripletBeats,
      0,
      maxEndQ,
    );
    workingScore = writeQuantizedNotesToStaff(
      workingScore,
      { partIndex: 0, staffIndex: 1 },
      leftHand,
      tripletBeats,
      0,
      maxEndQ,
    );
  } else if (profile.family === 'voice_hum' && options.clickAligned) {
    // Short metronome-aligned Hum-to-Score take: uses `applyHumTranscriptionToScore`
    workingScore = applyHumTranscriptionToScore(
      workingScore,
      { partIndex: 0, staffIndex: 0 },
      warpedMidiNotes,
      100,
      0,
      CANONICAL_QUARTER_MS,
    );
  } else if (profile.family === 'voice_hum') {
    // Free-tempo / uploaded Vocal & Hum audio: close micro-breath releases (`<= 0.35` beats)
    // in-place onto the preceding note WITHOUT shifting subsequent note onsets (`no carry`!)
    // so multi-phrase songs maintain exact global bar alignment!
    const legatoVoiceNotes = warpedMidiNotes
      .slice()
      .sort((a, b) => a.startMs - b.startMs)
      .map((n) => ({ ...n }));

    for (let i = 0; i < legatoVoiceNotes.length - 1; i++) {
      const cur = legatoVoiceNotes[i];
      const next = legatoVoiceNotes[i + 1];
      const gapMs = next.startMs - cur.endMs;

      if (cur.endMs > next.startMs) {
        cur.endMs = Math.max(cur.startMs + 45, next.startMs);
      } else if (gapMs > 0 && gapMs <= 0.35 * CANONICAL_QUARTER_MS) {
        cur.endMs = next.startMs;
      }
    }
    workingScore = applyTranscriptionToScore(
      workingScore,
      { partIndex: 0, staffIndex: 0 },
      legatoVoiceNotes,
      100,
      0,
      {
        finestSubdivision,
        allowTriplets,
        preWarpedBeats: true,
      },
    );
  } else {
    // Single-staff Solo Instrument (Violin, Viola, Cello, Contrabass, 1-staff Piano):
    // Full polyphonic double-stop & 2-voice support!
    workingScore = applyTranscriptionToScore(
      workingScore,
      { partIndex: 0, staffIndex: 0 },
      warpedMidiNotes,
      100,
      0,
      {
        finestSubdivision,
        allowTriplets,
        preWarpedBeats: true,
      },
    );
  }

  // Restore true estimated tempo BPM onto the finished score
  const finalScore = new Score(
    workingScore.title,
    workingScore.composer,
    workingScore.keySignature,
    workingScore.parts,
    beatMap.bpm,
  ).setInitialTimeSignature(beatMap.timeSignature) as Score;

  // Compute per-bar confidence & exact `[startSec, endSec]` audio slice per measure
  const numMeasures = finalScore.parts[0]?.staves[0]?.measures.length ?? 1;
  const measureConfidence: number[] = [];
  const measureAudioSpans: MeasureAudioSpan[] = [];
  let cursorQ = 0;

  for (let m = 0; m < numMeasures; m++) {
    const ts = finalScore.getTimeSignatureAt(m);
    const lenQ = getMeasureLengthQuarters(ts);
    const mStartQ = cursorQ;
    const mEndQ = cursorQ + lenQ;

    const inBar = shifted.filter((s) => s.onsetQuarter >= mStartQ - 0.05 && s.onsetQuarter < mEndQ);
    const meanNoteConf =
      inBar.length > 0 ? inBar.reduce((sum, s) => sum + s.confidence, 0) / inBar.length : 0.92;
    const gridPenalty = Math.min(0.28, beatMap.gridResidual * 1.4);
    const handPenalty = profile.staves === 2 ? Math.min(0.15, handAmbiguity * 0.25) : 0;
    const conf = Math.max(0.15, Math.min(0.99, meanNoteConf - gridPenalty - handPenalty));

    const startSec = Math.max(0, beatMap.quarterToSec(originQuarter + mStartQ));
    const endSec = Math.min(
      totalDurationSec,
      Math.max(startSec + 0.2, beatMap.quarterToSec(originQuarter + mEndQ)),
    );

    measureConfidence.push(Math.round(conf * 1000) / 1000);
    measureAudioSpans.push({
      measureIndex: m,
      startSec: Math.round(startSec * 1000) / 1000,
      endSec: Math.round(endSec * 1000) / 1000,
      confidence: Math.round(conf * 1000) / 1000,
    });
    cursorQ += lenQ;
  }

  // Attach `audioImportV1` review metadata onto `finalScore.layoutConfig` so `ImportReviewBar`
  // highlights uncertain bars and lets the user play the exact `[startSec, endSec]` original audio slice!
  const finalScoreWithReview = finalScore.withLayoutConfig({
    ...(finalScore.layoutConfig ?? {}),
    audioImportV1: {
      measureConfidence,
      measureAudioSpans,
      checkedBars: [],
    },
  }) as Score;

  return {
    score: finalScoreWithReview,
    acousticNotes: notes,
    pedalSpans,
    profile,
    beatMap,
    measureConfidence,
    measureAudioSpans,
  };
}

/**
 * Full Stage A -> Stage B pipeline from mono PCM samples.
 */
export async function transcribeAudioPcmToScore(
  monoSamples: Float32Array,
  sampleRate: number,
  options: TranscribeAudioOptions = {},
): Promise<AudioTranscriptionResult> {
  const maxDur = options.maxDurationSec ?? MAX_AUDIO_DURATION_SEC;
  const durationSec = sampleRate > 0 ? monoSamples.length / sampleRate : 0;

  if (durationSec > maxDur + 0.5) {
    throw new AudioDurationLimitError(durationSec, maxDur);
  }

  options.onProgress?.('decoding', 0.1);
  const normalized = normalizeAudioPcm(monoSamples);
  const realAudio22k = resampleMonoPcm(normalized, sampleRate, 22050);
  const realEnv = computeSpectralEnvelope(realAudio22k, 22050, 100);

  options.onProgress?.('profiling', 0.2);
  const mode = options.instrumentMode ?? 'auto';

  // Automatic concert-pitch normalization (`A = 415..446 Hz` -> `A = 440.0 Hz`):
  // Only triggers when circular pitch-grid concentration `R >= 0.80` (fixed-temperament keyboard)
  // AND tuning offset is >= 22 cents off A=440Hz (e.g. Classical fortepiano at A=424Hz or A=432Hz).
  const tuning =
    mode === 'voice_hum'
      ? { tuningSemitones: 0, concentration: 0 }
      : estimateConcertTuningSemitones(realAudio22k, 22050);
  const tuningAlpha =
    Math.abs(tuning.tuningSemitones) >= 0.22 ? Math.pow(2, tuning.tuningSemitones / 12) : 1;
  const effectiveSampleRate = sampleRate / tuningAlpha;

  const audio22k =
    tuningAlpha === 1 ? realAudio22k : resampleMonoPcm(normalized, effectiveSampleRate, 22050);
  const env = tuningAlpha === 1 ? realEnv : computeSpectralEnvelope(audio22k, 22050, 100);

  // Fast solo_hcqt pass (230 KB model): needed for auto-profiling AND directly used for Bowed Strings / Voice!
  const needSoloPass = mode !== 'piano' && mode !== 'piano_1h';
  const soloPost = needSoloPass
    ? await runSoloHcqtAmt(audio22k, (p) => {
        if (mode !== 'auto') options.onProgress?.('detecting_notes', 0.25 + 0.55 * p);
      })
    : null;

  let profile: InstrumentProfileResult;

  if (soloPost) {
    profile = profileAudioInstrument(soloPost, env, mode);
  } else {
    // Explicit Piano mode: run high-res Piano model directly and infer 1 vs 2 staves from decoded notes!
    profile = {
      family: 'piano',
      preset: InstrumentPreset.Piano,
      staves: mode === 'piano_1h' ? 1 : 2,
      clef: Clef.Treble,
      medianMidi: 60,
      pitchSpanSemitones: 24,
      polyphony90: 3,
      vibratoScore: 0,
      percussiveness: 3,
    };
  }

  let acousticNotes: DecodedNoteEvent[] = [];
  let pedalSpans: DecodedPedalSpan[] = [];

  if (profile.family === 'piano') {
    options.onProgress?.('detecting_notes', 0.3);
    const audio16k = resampleMonoPcm(normalized, effectiveSampleRate, 16000);
    const pianoPost = await runPianoAmt(audio16k, (p) =>
      options.onProgress?.('detecting_notes', 0.3 + 0.52 * p),
    );
    const decoded = decodePianoPosteriors(pianoPost);
    acousticNotes = decoded.notes;
    pedalSpans = decoded.pedals;

    // Self-verifying dual-model fallback (`mode === 'auto'`):
    // `piano_note.onnx` is trained exclusively on percussive piano hammers and goes nearly silent
    // on `senza vibrato` bowed strings. If `solo_hcqt` found >=12 clear sustained notes while
    // `piano_note.onnx` found <42% as many, re-route to `bowed_strings` automatically!
    if (mode === 'auto' && soloPost) {
      const calibFallbackSolo = await calibrateSoloHcqtPosteriors(soloPost, env, false);
      const bowFallback = decodeBowedStringPosteriors(calibFallbackSolo, env, {
        lowVibrato: profile.vibratoScore < 0.055,
      });
      const pianoTotalDur = acousticNotes.reduce(
        (s, n) => s + Math.max(0, n.notationOffsetSec - n.onsetSec),
        0,
      );
      const bowTotalDur = bowFallback.reduce(
        (s, n) => s + Math.max(0, n.notationOffsetSec - n.onsetSec),
        0,
      );
      const isWeakPianoOnStrings =
        bowFallback.length >= 12 &&
        (acousticNotes.length < bowFallback.length * 0.65 ||
          (acousticNotes.length < bowFallback.length * 0.85 && pianoTotalDur < bowTotalDur * 0.62));

      if (isWeakPianoOnStrings) {
        const bMidis = bowFallback
          .map((n) => n.midi)
          .slice()
          .sort((a, b) => a - b);
        const b05 = bMidis[Math.floor(bMidis.length * 0.05)];
        const b95 = bMidis[Math.min(bMidis.length - 1, Math.floor(bMidis.length * 0.95))];
        const bMed = bMidis[Math.floor(bMidis.length * 0.5)];
        let clef = Clef.Treble;
        let preset = InstrumentPreset.Violin;

        if (bMed < 45) {
          clef = Clef.Bass;
          preset = InstrumentPreset.DoubleBass;
        } else if (bMed < 58) {
          clef = Clef.Bass;
          preset = InstrumentPreset.Cello;
        } else if ((b05 >= 48 && b05 < 55) || (b05 >= 48 && b95 <= 77 && bMed < 65)) {
          clef = Clef.Alto;
          preset = InstrumentPreset.Viola;
        }
        acousticNotes = bowFallback;
        pedalSpans = [];
        profile = {
          ...profile,
          family: 'bowed_strings',
          preset,
          staves: 1,
          clef,
          medianMidi: bMed,
          pitchSpanSemitones: b95 - b05,
        };
      }
    }

    // Refine 1-staff vs 2-staff decision on explicit `'piano'` mode from actual decoded note range!
    if (mode === 'piano' && acousticNotes.length > 0) {
      const midis = acousticNotes
        .map((n) => n.midi)
        .slice()
        .sort((a, b) => a - b);
      const p05 = midis[Math.floor(midis.length * 0.05)];
      const p95 = midis[Math.min(midis.length - 1, Math.floor(midis.length * 0.95))];
      const med = midis[Math.floor(midis.length * 0.5)];
      const shouldUseGrandStaff = p95 - p05 >= 15 || (p05 <= 56 && p95 >= 62);
      profile = {
        ...profile,
        staves: shouldUseGrandStaff ? 2 : 1,
        clef: shouldUseGrandStaff ? Clef.Treble : med < 55 ? Clef.Bass : Clef.Treble,
        medianMidi: med,
        pitchSpanSemitones: p95 - p05,
      };
    }
  } else if (profile.family === 'bowed_strings' && soloPost) {
    const calibSolo = await calibrateSoloHcqtPosteriors(soloPost, env, false);
    acousticNotes = decodeBowedStringPosteriors(calibSolo, env, {
      lowVibrato: profile.vibratoScore < 0.055,
    });
  } else if (soloPost) {
    const calibVocal = await calibrateVocalPosteriors(soloPost, audio22k, env);
    acousticNotes = decodeVocalHumPosteriors(calibVocal, audio22k, 22050);
  }

  // Restore exact real-world timestamps when concert-pitch normalization resampled the buffer
  if (tuningAlpha !== 1) {
    acousticNotes = acousticNotes.map((n) => ({
      ...n,
      onsetSec: n.onsetSec / tuningAlpha,
      offsetSec: n.offsetSec / tuningAlpha,
      notationOffsetSec: n.notationOffsetSec / tuningAlpha,
    }));
    pedalSpans = pedalSpans.map((p) => ({
      onsetSec: p.onsetSec / tuningAlpha,
      offsetSec: p.offsetSec / tuningAlpha,
    }));
  }

  options.onProgress?.('engraving', 0.88);
  const result = engraveDecodedNotesToScore(
    acousticNotes,
    durationSec,
    profile,
    pedalSpans,
    realEnv,
    options,
  );
  options.onProgress?.('engraving', 1.0);
  return result;
}

/**
 * Replaces a target staff region in an existing `Score` using the unified offline
 * vocal/hum buffer pipeline (powering Editor `useHumTranscribe`!).
 */
export async function transcribeHumBufferIntoScore(
  score: Score,
  target: TranscribeStaffTarget,
  monoSamples: Float32Array,
  sampleRate: number,
  playbackSpeed: number,
  startMeasure = 0,
  recordingQuarterMs?: number,
  clickAligned = true,
): Promise<{ nextScore: Score; detectedNotes: RecordedMidiNote[] }> {
  if (monoSamples.length === 0 || sampleRate <= 0) {
    return { nextScore: score, detectedNotes: [] };
  }

  // Trim the last ~75 ms on takes > 0.6s so a touchscreen "Stop" tap thump
  // right as recording ends never registers as a phantom trailing note.
  const stopTapTrimSamples =
    monoSamples.length > Math.round(sampleRate * 0.6) ? Math.round(sampleRate * 0.075) : 0;
  const effectiveSamples =
    stopTapTrimSamples > 0
      ? monoSamples.subarray(0, monoSamples.length - stopTapTrimSamples)
      : monoSamples;

  const normalized = normalizeAudioPcm(effectiveSamples);
  const audio22k = resampleMonoPcm(normalized, sampleRate, 22050);
  const env = computeSpectralEnvelope(audio22k, 22050, 100);
  const soloPost = await runSoloHcqtAmt(audio22k);
  const calibVocal = await calibrateVocalPosteriors(soloPost, audio22k, env);
  const rawDecoded = decodeVocalHumPosteriors(calibVocal, audio22k, 22050);
  const takeDurSec = effectiveSamples.length / sampleRate;
  const decoded =
    rawDecoded.length > 1
      ? rawDecoded.filter((n, idx) => {
          const isLast = idx === rawDecoded.length - 1;
          if (!isLast) return true;
          const dur = n.notationOffsetSec - n.onsetSec;
          const gapBefore = n.onsetSec - rawDecoded[idx - 1].notationOffsetSec;
          // Drop isolated <95ms trailing blips in the final 160ms right before Stop
          return !(dur < 0.095 && gapBefore >= 0.08 && n.onsetSec >= takeDurSec - 0.16);
        })
      : rawDecoded;

  if (decoded.length === 0) {
    return { nextScore: score, detectedNotes: [] };
  }

  if (clickAligned) {
    const asMidi: RecordedMidiNote[] = decoded.map((d) => ({
      midi: d.midi,
      velocity: d.velocity,
      startMs: d.onsetSec * 1000,
      endMs: d.notationOffsetSec * 1000,
    }));
    const nextScore = applyHumTranscriptionToScore(
      score,
      target,
      asMidi,
      playbackSpeed,
      startMeasure,
      recordingQuarterMs,
    );
    return { nextScore, detectedNotes: asMidi };
  }

  // Free-tempo hum into an existing score: estimate the singer's own tempo & beat curve first!
  const beatMap = estimateBeatAndMeter(decoded, takeDurSec, env, {
    knownTimeSignature: score.getTimeSignatureAt(startMeasure),
    clickAligned: false,
  });

  const minQ = Math.min(...decoded.map((d) => beatMap.secToQuarter(d.onsetSec)));
  const originQ = Math.max(0, Math.floor(minQ + 0.16));
  const warpedMidi: RecordedMidiNote[] = decoded.map((d) => {
    const qOn = Math.max(0, beatMap.secToQuarter(d.onsetSec) - originQ);
    const qOff = Math.max(qOn + 0.125, beatMap.secToQuarter(d.notationOffsetSec) - originQ);
    return {
      midi: d.midi,
      velocity: d.velocity,
      startMs: qOn * CANONICAL_QUARTER_MS,
      endMs: qOff * CANONICAL_QUARTER_MS,
    };
  });

  const engraved = applyHumTranscriptionToScore(
    score,
    target,
    warpedMidi,
    playbackSpeed,
    startMeasure,
    CANONICAL_QUARTER_MS,
  );
  // Preserve the singer's estimated free-tempo BPM on the returned score
  const nextScore = new Score(
    engraved.title,
    engraved.composer,
    engraved.keySignature,
    engraved.parts,
    beatMap.bpm,
  );
  return { nextScore, detectedNotes: warpedMidi };
}
