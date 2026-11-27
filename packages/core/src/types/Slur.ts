export type CurveLineStyle = 'solid' | 'dashed' | 'dotted';

/**
 * Graphical Bezier control-point offsets in staff spaces (`lineSpacing` units)
 * for custom curve shaping in Engrave Mode (`ENG-SLUR`).
 */
export interface SlurControlOffsets {
  startDx?: number;
  startDy?: number;
  cp1Dx?: number;
  cp1Dy?: number;
  cp2Dx?: number;
  cp2Dy?: number;
  endDx?: number;
  endDy?: number;
}

export interface Slur {
  placement: 'start' | 'stop';
  direction?: 'up' | 'down';
  number?: number;
  lineType?: CurveLineStyle;
  sCurve?: boolean;
  /** Custom Bezier control-point offsets in staff spaces (`ENG-SLUR`). */
  bezierOffsets?: SlurControlOffsets;
}
