import {
  FollowerInstrumentProfile,
  FollowerObservationFrame,
  FollowerPositionState,
  ScoreFollowerEngine,
  ScoreFollowerOptions,
} from './ScoreFollowerEngine';
import { CompiledFollowerScore } from './scoreCompiler';
import { SpectralFeatureExtractor } from './spectralFeatures';

export type FollowerWorkerInboundMessage =
  | {
      type: 'init';
      compiled: CompiledFollowerScore;
      options?: ScoreFollowerOptions;
      sampleRate?: number;
      fftSize?: number;
    }
  | {
      type: 'pcm-frame';
      pcm: Float32Array;
      timeSec: number;
    }
  | {
      type: 'observation-frame';
      frame: FollowerObservationFrame;
    }
  | {
      type: 'seek-measure';
      measureIndex: number;
    }
  | {
      type: 'reset';
      stepIndex?: number;
    }
  | {
      type: 'set-instrument';
      instrumentProfile: FollowerInstrumentProfile;
    };

export type FollowerWorkerOutboundMessage =
  | {
      type: 'state';
      state: FollowerPositionState;
      rms: number;
    }
  | {
      type: 'ready';
    };

/**
 * Pure message processor that can run inside a dedicated Web Worker (`self.onmessage`)
 * or in-process as a fallback when `Worker` is unavailable in SSR/test environments.
 */
export class FollowerWorkerProcessor {
  private engine: ScoreFollowerEngine | null = null;
  private extractor: SpectralFeatureExtractor | null = null;
  private readonly onOutbound: (msg: FollowerWorkerOutboundMessage) => void;

  constructor(onOutbound: (msg: FollowerWorkerOutboundMessage) => void) {
    this.onOutbound = onOutbound;
  }

  handleMessage(msg: FollowerWorkerInboundMessage): void {
    switch (msg.type) {
      case 'init': {
        const profile = msg.options?.instrumentProfile ?? 'piano';
        this.engine = new ScoreFollowerEngine(msg.compiled, msg.options);
        this.extractor = new SpectralFeatureExtractor({
          sampleRate: msg.sampleRate ?? 44100,
          fftSize: msg.fftSize ?? 2048,
          instrumentProfile: profile,
        });
        this.onOutbound({ type: 'ready' });
        break;
      }
      case 'pcm-frame': {
        if (!this.engine || !this.extractor) return;
        const obs = this.extractor.extractFrame(msg.pcm, msg.timeSec);
        const state = this.engine.stepFrame(obs);
        this.onOutbound({ type: 'state', state, rms: obs.rms });
        break;
      }
      case 'observation-frame': {
        if (!this.engine) return;
        const state = this.engine.stepFrame(msg.frame);
        this.onOutbound({ type: 'state', state, rms: msg.frame.rms });
        break;
      }
      case 'seek-measure': {
        if (!this.engine) return;
        this.engine.seekToMeasure(msg.measureIndex);
        this.onOutbound({ type: 'state', state: this.engine.getState(), rms: 0 });
        break;
      }
      case 'reset': {
        if (!this.engine) return;
        this.engine.reset(msg.stepIndex ?? 0);
        this.extractor?.reset();
        this.onOutbound({ type: 'state', state: this.engine.getState(), rms: 0 });
        break;
      }
      case 'set-instrument': {
        this.extractor?.setInstrumentProfile(msg.instrumentProfile);
        break;
      }
    }
  }
}

// Attach to Web Worker global scope when loaded as a worker script
if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function' &&
  typeof window === 'undefined'
) {
  const workerSelf = self as unknown as {
    postMessage: (msg: FollowerWorkerOutboundMessage) => void;
    onmessage: ((e: MessageEvent<FollowerWorkerInboundMessage>) => void) | null;
  };
  const processor = new FollowerWorkerProcessor((out) => workerSelf.postMessage(out));

  workerSelf.onmessage = (e: MessageEvent<FollowerWorkerInboundMessage>) => {
    processor.handleMessage(e.data);
  };
}
