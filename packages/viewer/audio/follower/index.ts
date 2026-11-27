export {
  compileScoreForFollower,
  buildHarmonicChroma,
  normalizeChroma,
  chromaCosineSimilarity,
} from './scoreCompiler';
export type { CompileFollowerOptions, CompiledFollowerScore, FollowerStep } from './scoreCompiler';

export {
  ScoreFollowerEngine,
  computeStepEmissionSimilarity,
  scoreMonophonicPitch,
} from './ScoreFollowerEngine';
export type {
  FollowerInstrumentProfile,
  FollowerStatus,
  FollowerObservationFrame,
  ScoreFollowerOptions,
  FollowerPositionState,
} from './ScoreFollowerEngine';

export { SpectralFeatureExtractor, fftInPlace } from './spectralFeatures';
export type { SpectralExtractorOptions } from './spectralFeatures';

export { AudioFollowerInput } from './AudioFollowerInput';
export type { AudioFollowerInputOptions, FollowerInputSource } from './AudioFollowerInput';

export { FollowerWorkerProcessor } from './follower.worker';
export type {
  FollowerWorkerInboundMessage,
  FollowerWorkerOutboundMessage,
} from './follower.worker';
