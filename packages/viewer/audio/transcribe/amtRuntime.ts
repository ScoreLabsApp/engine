/**
 * Browser-native (`onnxruntime-web` WebGPU + WASM SIMD) & Node CLI (`onnxruntime-node`)
 * ONNX runtime manager for the Unified Audio & Hum-to-Score Engine.
 *
 * Lazy-loads models only when needed:
 *   - `solo_hcqt.onnx` (~230 KB): fast multi-instrument & vocal/bowed-string contour + note + onset
 *   - `piano_note.onnx` (~40.5 MB) + `piano_pedal.onnx` (~18.5 MB) + `piano_mel_w.bin`:
 *     high-resolution 88-key Piano onset/offset/frame/velocity + sustain pedal regression
 */
import { type SpectralEnvelope, computePianoLogMel } from './audioDsp';

interface OrtTensor {
  data: Float32Array;
  dims: readonly number[];
}

interface OrtSession {
  run: (feeds: Record<string, unknown>, fetches?: string[]) => Promise<Record<string, OrtTensor>>;
}

interface OrtModule {
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
  InferenceSession: {
    create: (model: string | Uint8Array, options?: Record<string, unknown>) => Promise<OrtSession>;
  };
  env?: { wasm?: { wasmPaths?: string; numThreads?: number } };
}

export interface PianoRawPosteriors {
  frames: number;
  fps: number;
  /** Flattened [frames * 88] */
  regOnset: Float32Array;
  /** Flattened [frames * 88] */
  regOffset: Float32Array;
  /** Flattened [frames * 88] */
  frameProb: Float32Array;
  /** Flattened [frames * 88] */
  velocity: Float32Array;
  /** Flattened [frames] */
  pedalFrame: Float32Array;
  /** Flattened [frames] */
  pedalOffset: Float32Array;
  /** True when `regOnset` has been refined by `piano_calib.onnx`. */
  calibrated?: boolean;
}

export interface SoloHcqtPosteriors {
  frames: number;
  /** Flattened [frames * 88] */
  noteProb: Float32Array;
  /** Flattened [frames * 88] */
  onsetProb: Float32Array;
  /** Flattened [frames * 264] (3 bins per semitone) */
  contourProb: Float32Array;
  /** Exact timestamp in seconds for each frame `0 .. frames - 1`. */
  frameTimesSec: Float32Array;
  /** True when refined by the pitch-translation-equivariant `solo_calib.onnx` posterior calibrator. */
  calibrated?: boolean;
}

export const SOLO_HCQT_REL_PATH = '/models/audio_amt/solo_hcqt.onnx';
export const SOLO_CALIB_REL_PATH = '/models/audio_amt/solo_calib.onnx';
export const PIANO_NOTE_REL_PATH = '/models/audio_amt/piano_note.onnx';
export const PIANO_PEDAL_REL_PATH = '/models/audio_amt/piano_pedal.onnx';
export const PIANO_CALIB_REL_PATH = '/models/audio_amt/piano_calib.onnx';
export const PIANO_MEL_W_REL_PATH = '/models/audio_amt/piano_mel_w.bin';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
const NODE_FS = 'fs';
const NODE_PATH = 'path';
const NODE_ORT = 'onnxruntime-node';

let ortPromise: Promise<OrtModule> | null = null;
let soloSessionPromise: Promise<OrtSession> | null = null;
let soloCalibSessionPromise: Promise<OrtSession> | null = null;
let pianoCalibSessionPromise: Promise<OrtSession> | null = null;
let pianoBundlePromise: Promise<{
  noteSession: OrtSession;
  pedalSession: OrtSession;
  melW: Float32Array;
}> | null = null;

// Serialize runs per session because onnxruntime-web rejects concurrent runs on the same session
const sessionQueues = new WeakMap<OrtSession, Promise<unknown>>();

function enqueueSessionRun<T>(session: OrtSession, fn: () => Promise<T>): Promise<T> {
  const prev = sessionQueues.get(session) ?? Promise.resolve();
  const next = prev.then(fn);
  sessionQueues.set(
    session,
    next.catch(() => undefined),
  );
  return next;
}

async function getOrt(): Promise<OrtModule> {
  if (!ortPromise) {
    ortPromise = (async () => {
      if (isNode) {
        return (await import(/* @vite-ignore */ NODE_ORT)) as unknown as OrtModule;
      }

      const ort = (await import('onnxruntime-web')) as unknown as OrtModule;

      if (
        typeof globalThis !== 'undefined' &&
        (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated &&
        ort.env?.wasm &&
        !ort.env.wasm.numThreads
      ) {
        const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
        ort.env.wasm.numThreads = Math.min(4, Math.max(1, hc));
      }
      return ort;
    })();
  }
  return ortPromise;
}

async function resolveNodeAssetPath(relUrl: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ NODE_FS)) as typeof import('fs');
  const path = (await import(/* @vite-ignore */ NODE_PATH)) as typeof import('path');
  const cleanRel = relUrl.replace(/^\//, '');
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, 'public', cleanRel),
    path.resolve(cwd, 'frontend/website/public', cleanRel),
    path.resolve(cwd, '../../frontend/website/public', cleanRel),
    path.resolve(cwd, '../../packages/viewer/public', cleanRel),
    path.resolve(cwd, '../viewer/public', cleanRel),
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`AMT model asset not found in Node paths for ${relUrl}`);
}

async function fetchBrowserBinary(relUrl: string): Promise<ArrayBuffer> {
  const candidates = [relUrl];
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const baseUrl = metaEnv?.BASE_URL;

  if (baseUrl && baseUrl !== '/') {
    candidates.unshift(`${baseUrl.replace(/\/$/, '')}${relUrl}`);
  }

  const websiteUrl = metaEnv?.VITE_WEBSITE_URL || metaEnv?.VITE_APP_URL;

  if (websiteUrl) {
    candidates.push(`${websiteUrl.replace(/\/$/, '')}${relUrl}`);
  }

  let lastErr: unknown = null;

  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.arrayBuffer();
      lastErr = new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed to fetch AMT asset ${relUrl}`, { cause: lastErr });
}

async function createSessionForAsset(ort: OrtModule, relUrl: string): Promise<OrtSession> {
  if (isNode) {
    const filePath = await resolveNodeAssetPath(relUrl);
    const intraThreads = Math.max(1, Number(process.env.AMT_ORT_THREADS ?? '2'));
    return ort.InferenceSession.create(filePath, { intraOpNumThreads: intraThreads });
  }

  const bytes = await fetchBrowserBinary(relUrl);
  return ort.InferenceSession.create(new Uint8Array(bytes), {
    executionProviders: ['webgpu', 'wasm'],
  });
}

async function loadSoloSession(): Promise<OrtSession> {
  if (!soloSessionPromise) {
    soloSessionPromise = (async () => {
      const ort = await getOrt();
      return createSessionForAsset(ort, SOLO_HCQT_REL_PATH);
    })().catch((err) => {
      soloSessionPromise = null;
      throw err;
    });
  }
  return soloSessionPromise;
}

async function loadSoloCalibSession(): Promise<OrtSession> {
  if (!soloCalibSessionPromise) {
    soloCalibSessionPromise = (async () => {
      const ort = await getOrt();
      return createSessionForAsset(ort, SOLO_CALIB_REL_PATH);
    })().catch((err) => {
      soloCalibSessionPromise = null;
      throw err;
    });
  }
  return soloCalibSessionPromise;
}

async function loadPianoCalibSession(): Promise<OrtSession> {
  if (!pianoCalibSessionPromise) {
    pianoCalibSessionPromise = (async () => {
      const ort = await getOrt();
      return createSessionForAsset(ort, PIANO_CALIB_REL_PATH);
    })().catch((err) => {
      pianoCalibSessionPromise = null;
      throw err;
    });
  }
  return pianoCalibSessionPromise;
}

async function loadPianoBundle(): Promise<{
  noteSession: OrtSession;
  pedalSession: OrtSession;
  melW: Float32Array;
}> {
  if (!pianoBundlePromise) {
    pianoBundlePromise = (async () => {
      const ort = await getOrt();
      let melBytes: ArrayBuffer;

      if (isNode) {
        const fs = (await import(/* @vite-ignore */ NODE_FS)) as typeof import('fs');
        const p = await resolveNodeAssetPath(PIANO_MEL_W_REL_PATH);
        const buf = fs.readFileSync(p);
        melBytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      } else {
        melBytes = await fetchBrowserBinary(PIANO_MEL_W_REL_PATH);
      }

      const [noteSession, pedalSession] = await Promise.all([
        createSessionForAsset(ort, PIANO_NOTE_REL_PATH),
        createSessionForAsset(ort, PIANO_PEDAL_REL_PATH),
      ]);
      return {
        noteSession,
        pedalSession,
        melW: new Float32Array(melBytes),
      };
    })().catch((err) => {
      pianoBundlePromise = null;
      throw err;
    });
  }
  return pianoBundlePromise;
}

// ---------------------------------------------------------------------------
// 1. Solo / Bowed-Strings / Vocal HCQT Inference (`solo_hcqt.onnx`, 22050 Hz)
// ---------------------------------------------------------------------------

const BP_SAMPLE_RATE = 22050;
const BP_FFT_HOP = 256;
const BP_ANNOT_FPS = 86; // Math.floor(22050 / 256)
const BP_WINDOW_SEC = 2;
const BP_ANNOT_N_FRAMES = BP_ANNOT_FPS * BP_WINDOW_SEC; // 172
const BP_AUDIO_N_SAMPLES = BP_SAMPLE_RATE * BP_WINDOW_SEC - BP_FFT_HOP; // 43844
const BP_OVERLAP_FRAMES = 30;
const BP_HALF_OVERLAP = BP_OVERLAP_FRAMES >> 1; // 15
const BP_INTERIOR_FRAMES = BP_ANNOT_N_FRAMES - BP_OVERLAP_FRAMES; // 142
const BP_OVERLAP_SAMPLES = BP_OVERLAP_FRAMES * BP_FFT_HOP; // 7680
const BP_HOP_SAMPLES = BP_AUDIO_N_SAMPLES - BP_OVERLAP_SAMPLES; // 36164
const BP_MAGIC_ALIGNMENT_OFFSET = 0.0018;

export function soloFrameIndexToSeconds(frameIndex: number): number {
  const originalTime = (frameIndex * BP_FFT_HOP) / BP_SAMPLE_RATE;
  const windowNumber = Math.floor(frameIndex / BP_ANNOT_N_FRAMES);
  const windowOffset =
    (BP_FFT_HOP / BP_SAMPLE_RATE) * (BP_ANNOT_N_FRAMES - BP_AUDIO_N_SAMPLES / BP_FFT_HOP) +
    BP_MAGIC_ALIGNMENT_OFFSET;
  return Math.max(0, originalTime - windowOffset * windowNumber);
}

export async function runSoloHcqtAmt(
  audio22k: Float32Array,
  onProgress?: (fraction: number) => void,
): Promise<SoloHcqtPosteriors> {
  const ort = await getOrt();
  const session = await loadSoloSession();

  const originalLength = audio22k.length;
  const halfOverlapSamples = BP_OVERLAP_SAMPLES >> 1; // 3840
  const padded = new Float32Array(halfOverlapSamples + originalLength);
  padded.set(audio22k, halfOverlapSamples);

  const windowStarts: number[] = [];

  for (let i = 0; i < padded.length; i += BP_HOP_SAMPLES) {
    windowStarts.push(i);
  }

  const totalUnwrappedFrames = Math.max(
    1,
    Math.floor((originalLength / BP_HOP_SAMPLES) * BP_INTERIOR_FRAMES),
  );
  const maxPossibleFrames = windowStarts.length * BP_INTERIOR_FRAMES;
  const finalFrames = Math.min(totalUnwrappedFrames, maxPossibleFrames);

  const noteProb = new Float32Array(finalFrames * 88);
  const onsetProb = new Float32Array(finalFrames * 88);
  const contourProb = new Float32Array(finalFrames * 264);

  const windowBuf = new Float32Array(BP_AUDIO_N_SAMPLES);
  let writeFrame = 0;

  for (let w = 0; w < windowStarts.length; w++) {
    const start = windowStarts[w];
    windowBuf.fill(0);
    const sliceEnd = Math.min(padded.length, start + BP_AUDIO_N_SAMPLES);

    if (sliceEnd > start) {
      windowBuf.set(padded.subarray(start, sliceEnd), 0);
    }

    const inputTensor = new ort.Tensor('float32', new Float32Array(windowBuf), [
      1,
      BP_AUDIO_N_SAMPLES,
      1,
    ]);
    const out = await enqueueSessionRun(session, () =>
      session.run({ 'serving_default_input_2:0': inputTensor }, [
        'StatefulPartitionedCall:1',
        'StatefulPartitionedCall:2',
        'StatefulPartitionedCall:0',
      ]),
    );

    const wNote = out['StatefulPartitionedCall:1'].data;
    const wOnset = out['StatefulPartitionedCall:2'].data;
    const wContour = out['StatefulPartitionedCall:0'].data;

    const framesToCopy = Math.min(BP_INTERIOR_FRAMES, finalFrames - writeFrame);

    if (framesToCopy > 0) {
      noteProb.set(
        wNote.subarray(BP_HALF_OVERLAP * 88, (BP_HALF_OVERLAP + framesToCopy) * 88),
        writeFrame * 88,
      );
      onsetProb.set(
        wOnset.subarray(BP_HALF_OVERLAP * 88, (BP_HALF_OVERLAP + framesToCopy) * 88),
        writeFrame * 88,
      );
      contourProb.set(
        wContour.subarray(BP_HALF_OVERLAP * 264, (BP_HALF_OVERLAP + framesToCopy) * 264),
        writeFrame * 264,
      );
      writeFrame += framesToCopy;
    }

    onProgress?.((w + 1) / windowStarts.length);
    if (writeFrame >= finalFrames) break;
  }

  const frameTimesSec = new Float32Array(writeFrame);

  for (let f = 0; f < writeFrame; f++) {
    frameTimesSec[f] = soloFrameIndexToSeconds(f);
  }

  return {
    frames: writeFrame,
    noteProb: writeFrame === finalFrames ? noteProb : noteProb.subarray(0, writeFrame * 88),
    onsetProb: writeFrame === finalFrames ? onsetProb : onsetProb.subarray(0, writeFrame * 88),
    contourProb:
      writeFrame === finalFrames ? contourProb : contourProb.subarray(0, writeFrame * 264),
    frameTimesSec,
  };
}

/**
 * Runs the lightweight (~420 KB) pitch-translation-equivariant 2D Dilated ResNet
 * posterior calibrator (`solo_calib.onnx`) on `SoloHcqtPosteriors` + `SpectralEnvelope`.
 * Suppresses Cello/Viola harmonic partials (+12/+19), de-ripples 5-6 Hz vibrato LFO onset
 * oscillations, and aligns slow bow/vocal attack ramps onto true acoustic onset times.
 */
export async function calibrateSoloHcqtPosteriors(
  solo: SoloHcqtPosteriors,
  env?: SpectralEnvelope,
  isVoice = false,
): Promise<SoloHcqtPosteriors> {
  if (solo.frames < 4) return solo;

  try {
    const ort = await getOrt();
    const session = await loadSoloCalibSession();
    const T = solo.frames;
    const feat = new Float32Array(9 * T * 88);

    let p95Rms = 0.1;

    if (env && env.rms.length > 0) {
      const sorted = Array.from(env.rms).sort((a, b) => a - b);
      p95Rms = Math.max(1e-4, sorted[Math.floor(sorted.length * 0.95)] ?? 0.1);
    }

    const voiceFlag = isVoice ? 1.0 : 0.0;

    for (let t = 0; t < T; t++) {
      const sec = solo.frameTimesSec[t];
      const normRms =
        env && env.rms.length > 0
          ? Math.min(
              1.5,
              env.rms[Math.min(env.rms.length - 1, Math.max(0, Math.round(sec * env.fps)))] /
                p95Rms,
            )
          : 0.5;

      for (let k = 0; k < 88; k++) {
        const baseIdx = t * 88 + k;
        feat[0 * T * 88 + baseIdx] = solo.noteProb[baseIdx];
        feat[1 * T * 88 + baseIdx] = solo.onsetProb[baseIdx];
        feat[2 * T * 88 + baseIdx] = solo.contourProb[t * 264 + 3 * k];
        feat[3 * T * 88 + baseIdx] = solo.contourProb[t * 264 + 3 * k + 1];
        feat[4 * T * 88 + baseIdx] = solo.contourProb[t * 264 + 3 * k + 2];
        feat[5 * T * 88 + baseIdx] = k >= 12 ? solo.noteProb[t * 88 + (k - 12)] : 0;
        feat[6 * T * 88 + baseIdx] = k >= 19 ? solo.noteProb[t * 88 + (k - 19)] : 0;
        feat[7 * T * 88 + baseIdx] = normRms;
        feat[8 * T * 88 + baseIdx] = voiceFlag;
      }
    }

    const inputTensor = new ort.Tensor('float32', feat, [1, 9, T, 88]);
    const out = await enqueueSessionRun(session, () => session.run({ features: inputTensor }));
    const calibrated = out.calibrated.data;
    const plane = T * 88;

    return {
      frames: T,
      noteProb: new Float32Array(calibrated.subarray(0, plane)),
      onsetProb: new Float32Array(calibrated.subarray(plane, plane * 2)),
      contourProb: solo.contourProb,
      frameTimesSec: solo.frameTimesSec,
      calibrated: true,
    };
  } catch {
    return solo;
  }
}

// ---------------------------------------------------------------------------
// 2. High-Resolution Piano + Sustain Pedal Inference (`piano_note.onnx` + `piano_pedal.onnx`, 16000 Hz)
// ---------------------------------------------------------------------------

const PIANO_SR = 16000;
const PIANO_FPS = 100;
const PIANO_HOP = PIANO_SR / PIANO_FPS; // 160
const PIANO_SEGMENT_SAMPLES = PIANO_SR * 10; // 160,000 (10s)
const PIANO_STEP_SAMPLES = PIANO_SR * 8; // 128,000 (8s step = 2s / 200-frame bidirectional overlap, ~1.6x faster!)
const PIANO_SEGMENT_FRAMES = 1000; // after trimming the 1001st center=True frame

export async function runPianoAmt(
  audio16k: Float32Array,
  onProgress?: (fraction: number) => void,
): Promise<PianoRawPosteriors> {
  const ort = await getOrt();
  const { noteSession, pedalSession, melW } = await loadPianoBundle();

  const origSamples = audio16k.length;
  const origFrames = Math.max(1, Math.ceil(origSamples / PIANO_HOP));
  const numSteps =
    origSamples <= PIANO_SEGMENT_SAMPLES
      ? 1
      : 1 + Math.ceil((origSamples - PIANO_SEGMENT_SAMPLES) / PIANO_STEP_SAMPLES);
  const paddedLen =
    numSteps === 1
      ? PIANO_SEGMENT_SAMPLES
      : PIANO_SEGMENT_SAMPLES + (numSteps - 1) * PIANO_STEP_SAMPLES;
  const padded = new Float32Array(paddedLen);
  padded.set(audio16k, 0);

  const starts: number[] = [];

  for (let i = 0; i < numSteps; i++) {
    starts.push(i * PIANO_STEP_SAMPLES);
  }

  const segRegOnset: Float32Array[] = [];
  const segRegOffset: Float32Array[] = [];
  const segFrameProb: Float32Array[] = [];
  const segVelocity: Float32Array[] = [];
  const segPedalFrame: Float32Array[] = [];
  const segPedalOffset: Float32Array[] = [];

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const chunk = padded.subarray(start, start + PIANO_SEGMENT_SAMPLES);
    const { logmel, frames } = computePianoLogMel(chunk, melW);
    const inputTensor = new ort.Tensor('float32', logmel, [1, frames, 229]);

    const [noteOut, pedalOut] = await Promise.all([
      enqueueSessionRun(noteSession, () => noteSession.run({ logmel: inputTensor })),
      enqueueSessionRun(pedalSession, () => pedalSession.run({ logmel: inputTensor })),
    ]);

    // Trim last frame (1001 -> 1000) just as Kong's `deframe` does (`x[:, 0:-1, :]`)
    const usable = Math.min(PIANO_SEGMENT_FRAMES, frames - 1);
    segRegOnset.push(noteOut.reg_onset.data.subarray(0, usable * 88));
    segRegOffset.push(noteOut.reg_offset.data.subarray(0, usable * 88));
    segFrameProb.push(noteOut.frame_prob.data.subarray(0, usable * 88));
    segVelocity.push(noteOut.velocity.data.subarray(0, usable * 88));
    segPedalFrame.push(pedalOut.pedal_frame.data.subarray(0, usable));
    segPedalOffset.push(pedalOut.pedal_offset.data.subarray(0, usable));

    onProgress?.((i + 1) / starts.length);
  }

  const deframe = (chunks: Float32Array[], classes: number): Float32Array => {
    if (chunks.length === 1) {
      return chunks[0].subarray(0, Math.min(chunks[0].length, origFrames * classes));
    }

    const overlapFrames = PIANO_SEGMENT_FRAMES - Math.round(PIANO_STEP_SAMPLES / PIANO_HOP); // 200
    const halfOverlap = overlapFrames >> 1; // 100 (1.0s margin on each side)
    const keepStart = halfOverlap; // 100
    const keepEnd = PIANO_SEGMENT_FRAMES - halfOverlap; // 900
    const parts: Float32Array[] = [];
    parts.push(chunks[0].subarray(0, keepEnd * classes));
    for (let i = 1; i < chunks.length - 1; i++) {
      parts.push(chunks[i].subarray(keepStart * classes, keepEnd * classes));
    }
    parts.push(chunks[chunks.length - 1].subarray(keepStart * classes));

    const totalLen = parts.reduce((s, p) => s + p.length, 0);
    const targetLen = Math.min(totalLen, origFrames * classes);
    const merged = new Float32Array(targetLen);
    let offset = 0;

    for (const part of parts) {
      const take = Math.min(part.length, targetLen - offset);
      if (take <= 0) break;
      merged.set(part.subarray(0, take), offset);
      offset += take;
    }
    return merged;
  };

  let regOnset = deframe(segRegOnset, 88);
  const regOffset = deframe(segRegOffset, 88);
  let frameProb = deframe(segFrameProb, 88);
  const velocity = deframe(segVelocity, 88);
  const pedalFrame = deframe(segPedalFrame, 1);
  const pedalOffset = deframe(segPedalOffset, 1);
  const actualFrames = Math.floor(regOnset.length / 88);
  let calibrated = false;

  if (actualFrames >= 8) {
    try {
      const calibSession = await loadPianoCalibSession();
      const T = actualFrames;
      const plane = T * 88;
      const feat = new Float32Array(8 * plane);

      for (let t = 0; t < T; t++) {
        const ped = pedalFrame[t];

        for (let k = 0; k < 88; k++) {
          const idx = t * 88 + k;
          feat[0 * plane + idx] = frameProb[idx];
          feat[1 * plane + idx] = regOnset[idx];
          feat[2 * plane + idx] = regOffset[idx];
          feat[3 * plane + idx] = velocity[idx];
          feat[4 * plane + idx] = ped;
          feat[5 * plane + idx] = k >= 12 ? frameProb[t * 88 + (k - 12)] : 0;
          feat[6 * plane + idx] = k >= 12 ? regOnset[t * 88 + (k - 12)] : 0;
          feat[7 * plane + idx] = k >= 19 ? frameProb[t * 88 + (k - 19)] : 0;
        }
      }

      const calibInput = new ort.Tensor('float32', feat, [1, 8, T, 88]);
      const calibOut = await enqueueSessionRun(calibSession, () =>
        calibSession.run({ features: calibInput }),
      );
      const calFrame = calibOut.calibrated.data.subarray(0, plane);
      const calOnset = calibOut.calibrated.data.subarray(plane, plane * 2);
      const blendedFrame = new Float32Array(plane);
      const blendedOnset = new Float32Array(plane);

      for (let i = 0; i < plane; i++) {
        blendedFrame[i] = 0.4 * frameProb[i] + 0.6 * calFrame[i];
        blendedOnset[i] = 0.25 * regOnset[i] + 0.75 * calOnset[i];
      }
      frameProb = blendedFrame;
      regOnset = blendedOnset;
      calibrated = true;
    } catch {
      // Fallback to raw Kong posteriors if calibrator asset is unavailable
    }
  }

  return {
    frames: actualFrames,
    fps: PIANO_FPS,
    regOnset,
    regOffset,
    frameProb,
    velocity,
    pedalFrame,
    pedalOffset,
    calibrated,
  };
}
