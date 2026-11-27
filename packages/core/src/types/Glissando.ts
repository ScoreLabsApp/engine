export enum GlissandoType {
  Wavy = 'wavy',
  Straight = 'straight',
  StraightGliss = 'straight-gliss',
  StraightPort = 'straight-port',
  Arrow = 'arrow',
}

export interface Glissando {
  type: GlissandoType;
  placement: 'start' | 'stop';
  /** Optional text printed along the glissando line ('gliss.' or 'port.', Behind Bars pp. 131–132). */
  text?: string;
  /** True for a headless / arrow-tipped glissando (Behind Bars p. 133). */
  arrow?: boolean;
}
