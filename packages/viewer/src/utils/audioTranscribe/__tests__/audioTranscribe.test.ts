import { describe, expect, it } from 'vitest';

import type {
  PianoRawPosteriors,
  SoloHcqtPosteriors,
} from '../../../../audio/transcribe/amtRuntime';
import {
  AudioDurationLimitError,
  MAX_AUDIO_DURATION_SEC,
  computeSpectralEnvelope,
} from '../../../../audio/transcribe/audioDsp';
import {
  type InstrumentProfileResult,
  profileAudioInstrument,
} from '../../../../audio/transcribe/instrumentProfiler';
import {
  type DecodedNoteEvent,
  decodeBowedStringPosteriors,
  decodePianoPosteriors,
  decodeVocalHumPosteriors,
} from '../../../../audio/transcribe/noteDecoder';
import { Clef, InstrumentPreset } from '../../../../models/types';
import { findBarIssues, importLayoutKeyOf, pdfImportLayoutOf } from '../../importReview';
import { runNotationDoctor } from '../../notationDoctor';
import { engraveDecodedNotesToScore, transcribeAudioPcmToScore } from '../audioScoreBuilder';
import { splitPianoHandsViterbi } from '../handSplitter';

describe('Unified Audio-to-Score Engine', () => {
  it('enforces the 5-minute AudioDurationLimitError cap before model inference', async () => {
    const sampleRate = 8000;
    const overLimitPcm = new Float32Array((MAX_AUDIO_DURATION_SEC + 5) * sampleRate);

    await expect(
      transcribeAudioPcmToScore(overLimitPcm, sampleRate, { instrumentMode: 'auto' }),
    ).rejects.toBeInstanceOf(AudioDurationLimitError);
  });

  it('decodes piano posteriors with sustain-pedal finger de-smearing and overtone suppression', () => {
    const frames = 200; // 2.0s at 100 fps
    const fps = 100;
    const regOnset = new Float32Array(frames * 88);
    const regOffset = new Float32Array(frames * 88);
    const frameProb = new Float32Array(frames * 88);
    const velocity = new Float32Array(frames * 88);
    const pedalFrame = new Float32Array(frames);
    const pedalOffset = new Float32Array(frames);

    // Sustain pedal depressed from 0.15s to 1.80s
    for (let f = 15; f <= 180; f++) {
      pedalFrame[f] = 0.92;
    }
    pedalOffset[180] = 0.85;

    // C4 (MIDI 60 -> key 39) struck at 0.20s, finger lifts at 0.55s while pedal rings to 1.80s
    const c4Key = 60 - 21;
    regOnset[19 * 88 + c4Key] = 0.4;
    regOnset[20 * 88 + c4Key] = 0.92;
    regOnset[21 * 88 + c4Key] = 0.45;
    velocity[20 * 88 + c4Key] = 0.78;
    for (let f = 20; f <= 180; f++) {
      frameProb[f * 88 + c4Key] = 0.88;
    }
    // Finger offset spike at frame 55 (0.55s)
    regOffset[54 * 88 + c4Key] = 0.35;
    regOffset[55 * 88 + c4Key] = 0.75;
    regOffset[56 * 88 + c4Key] = 0.35;

    // Weak +12 octave overtone ghost on C5 (MIDI 72 -> key 51) at same frame 20 with weak onset
    const c5Key = 72 - 21;
    regOnset[20 * 88 + c5Key] = 0.41;
    velocity[20 * 88 + c5Key] = 0.25;
    for (let f = 20; f <= 55; f++) {
      frameProb[f * 88 + c5Key] = 0.42;
    }

    const raw: PianoRawPosteriors = {
      frames,
      fps,
      regOnset,
      regOffset,
      frameProb,
      velocity,
      pedalFrame,
      pedalOffset,
    };

    const decoded = decodePianoPosteriors(raw);
    expect(decoded.pedals.length).toBe(1);
    expect(decoded.notes.length).toBe(1);
    expect(decoded.notes[0].midi).toBe(60);
    expect(decoded.notes[0].onsetSec).toBeCloseTo(0.2, 1);
    // Acoustic offset rings with the sustain pedal (~1.8s), while notationOffsetSec stops at finger lift (~0.55s)!
    expect(decoded.notes[0].offsetSec).toBeGreaterThan(1.5);
    expect(decoded.notes[0].notationOffsetSec).toBeLessThan(0.75);
  });

  it('separates low-vibrato bowed-string détaché strokes and refines bow-attack ramps', () => {
    const frames = 120;
    const noteProb = new Float32Array(frames * 88);
    const onsetProb = new Float32Array(frames * 88);
    const contourProb = new Float32Array(frames * 264);
    const frameTimesSec = new Float32Array(frames);

    for (let t = 0; t < frames; t++) {
      frameTimesSec[t] = t * 0.0116;
    }

    // Two repeated A4 (MIDI 69 -> key 48) détaché bow strokes separated by a brief bow change dip
    const a4Key = 69 - 21;
    // Stroke 1: ramp frames 10..13, sustain 14..42
    noteProb[10 * 88 + a4Key] = 0.15;
    noteProb[11 * 88 + a4Key] = 0.28;
    noteProb[12 * 88 + a4Key] = 0.44;
    onsetProb[13 * 88 + a4Key] = 0.46;
    for (let t = 13; t <= 42; t++) {
      noteProb[t * 88 + a4Key] = 0.85;
      contourProb[t * 264 + a4Key * 3 + 1] = 0.82;
    }
    // Brief bow-change dip at frames 43..44, then Stroke 2 re-attack at frame 45..80
    noteProb[43 * 88 + a4Key] = 0.32;
    noteProb[44 * 88 + a4Key] = 0.28;
    onsetProb[44 * 88 + a4Key] = 0.34;
    onsetProb[45 * 88 + a4Key] = 0.54;
    for (let t = 45; t <= 80; t++) {
      noteProb[t * 88 + a4Key] = 0.86;
      contourProb[t * 264 + a4Key * 3 + 1] = 0.84;
    }

    const solo: SoloHcqtPosteriors = {
      frames,
      noteProb,
      onsetProb,
      contourProb,
      frameTimesSec,
    };

    const dummyPcm = new Float32Array(Math.ceil(frames * 0.0116 * 22050));
    dummyPcm.fill(0.1);
    const env = computeSpectralEnvelope(dummyPcm, 22050, 100);

    const detache = decodeBowedStringPosteriors(solo, env, { lowVibrato: true });
    expect(detache.filter((n) => n.midi === 69).length).toBe(2);
    // Bow-attack foot refinement shifts onset back onto the initial bow-engagement ramp
    expect(detache[0].onsetSec).toBeLessThan(13 * 0.0116);

    // Under heavy vibrato mode, moderate internal swells (<0.68) stay merged as one sustained note
    const vibratoMerged = decodeBowedStringPosteriors(solo, env, { lowVibrato: false });
    expect(vibratoMerged.filter((n) => n.midi === 69).length).toBe(1);
  });

  it('decodes monophonic vocal hum contours cleanly across vibrato', () => {
    const sampleRate = 22050;
    const durationSec = 1.2;
    const pcm = new Float32Array(Math.round(durationSec * sampleRate));

    // Synthesize 2 sung notes: E4 (MIDI 64) for 0.55s, G4 (MIDI 67) for 0.55s with +/- 20 cent vibrato
    for (let i = 0; i < pcm.length; i++) {
      const sec = i / sampleRate;
      const midi = sec < 0.6 ? 64 : 67;
      const inGap = Math.abs(sec - 0.6) < 0.03;
      if (inGap) continue;
      const vibSemi = 0.18 * Math.sin(2 * Math.PI * 5.5 * sec);
      const hz = 440 * Math.pow(2, (midi + vibSemi - 69) / 12);
      pcm[i] = 0.45 * Math.sin(2 * Math.PI * hz * sec) + 0.15 * Math.sin(4 * Math.PI * hz * sec);
    }

    const frames = Math.floor(durationSec / 0.0116);
    const noteProb = new Float32Array(frames * 88);
    const onsetProb = new Float32Array(frames * 88);
    const contourProb = new Float32Array(frames * 264);
    const frameTimesSec = new Float32Array(frames);

    for (let t = 0; t < frames; t++) {
      const sec = t * 0.0116;
      frameTimesSec[t] = sec;
      if (Math.abs(sec - 0.6) < 0.03) continue;
      const key = (sec < 0.6 ? 64 : 67) - 21;
      noteProb[t * 88 + key] = 0.88;
      contourProb[t * 264 + key * 3 + 1] = 0.9;
    }
    onsetProb[1 * 88 + (64 - 21)] = 0.85;
    onsetProb[Math.round(0.63 / 0.0116) * 88 + (67 - 21)] = 0.85;

    const decoded = decodeVocalHumPosteriors(
      { frames, noteProb, onsetProb, contourProb, frameTimesSec },
      pcm,
      sampleRate,
    );
    expect(decoded.map((n) => n.midi)).toEqual([64, 67]);
  });

  it('splits 2-hand piano chords and respects sustained-melody hand span constraints', () => {
    // RH holds high A5 (MIDI 81) for 4 beats while middle-register C4+E4 accompaniment enters on beat 1
    const notes = [
      { id: 'bass1', midi: 48, onsetQuarter: 0, durationQuarter: 2, velocity: 80 },
      { id: 'mel1', midi: 81, onsetQuarter: 0, durationQuarter: 4, velocity: 92 },
      { id: 'acc1', midi: 60, onsetQuarter: 1, durationQuarter: 1, velocity: 70 },
      { id: 'acc2', midi: 64, onsetQuarter: 1, durationQuarter: 1, velocity: 70 },
    ];

    const split = splitPianoHandsViterbi(notes);
    expect(split.rightHand.map((n) => n.id)).toEqual(['mel1']);
    expect(
      split.leftHand
        .map((n) => n.id)
        .slice()
        .sort(),
    ).toEqual(['acc1', 'acc2', 'bass1']);
  });

  it('profiles solo cello without misclassifying overtones as 2-hand piano and engraves valid scores with review metadata', () => {
    const frames = 160;
    const noteProb = new Float32Array(frames * 88);
    const onsetProb = new Float32Array(frames * 88);
    const contourProb = new Float32Array(frames * 264);
    const frameTimesSec = new Float32Array(frames);

    // Solo cello playing C3 (MIDI 48 -> key 27) with natural +12 (C4) and +19 (G4) harmonics
    for (let t = 0; t < frames; t++) {
      frameTimesSec[t] = t * 0.0116;
      if (t >= 10 && t <= 140) {
        noteProb[t * 88 + (48 - 21)] = 0.9;
        noteProb[t * 88 + (60 - 21)] = 0.42; // octave harmonic
        noteProb[t * 88 + (67 - 21)] = 0.36; // 12th harmonic
        const vibBin = 1 + Math.round(Math.sin(t * 0.4));
        contourProb[t * 264 + (48 - 21) * 3 + Math.max(0, Math.min(2, vibBin))] = 0.88;
      }
    }

    const pcm = new Float32Array(Math.ceil(frames * 0.0116 * 22050)).fill(0.05);
    const env = computeSpectralEnvelope(pcm, 22050, 100);
    const celloProfile = profileAudioInstrument(
      { frames, noteProb, onsetProb, contourProb, frameTimesSec },
      env,
      'cello',
    );
    expect(celloProfile.family).toBe('bowed_strings');
    expect(celloProfile.staves).toBe(1);
    expect(celloProfile.clef).toBe(Clef.Bass);

    // Engrave a 2-hand Piano Grand Staff excerpt and verify Notation Doctor + ImportReviewBar summary
    const pianoProfile: InstrumentProfileResult = {
      family: 'piano',
      preset: InstrumentPreset.Piano,
      staves: 2,
      clef: Clef.Treble,
      medianMidi: 62,
      pitchSpanSemitones: 28,
      polyphony90: 3,
      vibratoScore: 0.02,
      percussiveness: 3.4,
    };
    const pianoEvents: DecodedNoteEvent[] = [
      {
        midi: 48,
        onsetSec: 0.0,
        offsetSec: 1.0,
        notationOffsetSec: 1.0,
        velocity: 82,
        confidence: 0.91,
      },
      {
        midi: 64,
        onsetSec: 0.0,
        offsetSec: 0.5,
        notationOffsetSec: 0.5,
        velocity: 88,
        confidence: 0.94,
      },
      {
        midi: 67,
        onsetSec: 0.5,
        offsetSec: 1.0,
        notationOffsetSec: 1.0,
        velocity: 86,
        confidence: 0.52,
      },
      {
        midi: 55,
        onsetSec: 1.0,
        offsetSec: 2.0,
        notationOffsetSec: 2.0,
        velocity: 80,
        confidence: 0.89,
      },
      {
        midi: 72,
        onsetSec: 1.0,
        offsetSec: 2.0,
        notationOffsetSec: 2.0,
        velocity: 90,
        confidence: 0.95,
      },
    ];

    const engraved = engraveDecodedNotesToScore(pianoEvents, 2.0, pianoProfile, [], env, {
      title: 'Grand Staff Test',
      knownBpm: 120,
    });

    expect(engraved.score.parts.length).toBe(1);
    expect(engraved.score.parts[0].staves.length).toBe(2);
    expect(engraved.score.parts[0].staves[0].clef).toBe(Clef.Treble);
    expect(engraved.score.parts[0].staves[1].clef).toBe(Clef.Bass);

    const doctor = runNotationDoctor(engraved.score);
    expect(doctor.score.parts[0].staves.length).toBe(2);
    for (const staff of doctor.score.parts[0].staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          if (voice.length === 0) continue;
          const voiceSum = voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
          expect(voiceSum).toBeCloseTo(4, 5);
        }
      }
    }

    expect(engraved.measureAudioSpans.length).toBeGreaterThan(0);
    expect(engraved.measureAudioSpans[0].endSec).toBeGreaterThan(
      engraved.measureAudioSpans[0].startSec,
    );

    const layoutKey = importLayoutKeyOf(engraved.score.layoutConfig);
    expect(layoutKey).toBe('audioImportV1');
    const reviewLayout = pdfImportLayoutOf(engraved.score.layoutConfig);
    expect(reviewLayout).toBeDefined();
    expect(reviewLayout?.measureAudioSpans?.length).toBe(engraved.measureAudioSpans.length);
    const barIssues = findBarIssues(engraved.score);
    expect(barIssues.every((issue) => issue.beatsOff === null)).toBe(true);
  });
});
