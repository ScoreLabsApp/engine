import * as THREE from 'three';

import type { StageMaterials } from '../materials';

export interface VenueContext {
  /** The scene's shared materials; a venue may use them, and must not dispose them. */
  mats: StageMaterials;
}

/**
 * One hall around the stage: its walls and ornament, plus its light and air. The floor, the
 * risers, the podium and the orchestra are the scene's own and stay the same in every hall.
 */
export interface VenueBuild {
  group: THREE.Group;
  /** Textures the venue made, disposed with it. */
  textures: THREE.Texture[];
  background: string;
  fog: { color: string; near: number; far: number };
  /** How strongly the room's reflections light the stage. */
  environmentIntensity: number;
  exposure: number;
}
