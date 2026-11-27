import type { OrchestraScene } from './OrchestraScene';

/** three.js and the scene load on demand, the first time someone opens the 3D stage. */
export function loadOrchestraScene(): Promise<typeof OrchestraScene> {
  return import('./OrchestraScene').then((m) => m.OrchestraScene);
}
