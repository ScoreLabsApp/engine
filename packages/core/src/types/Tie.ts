import { CurveLineStyle, SlurControlOffsets } from './Slur.js';

export interface TieSpan {
  placement: 'start' | 'stop' | 'continue';
  number?: number;
  lineType?: CurveLineStyle;
  direction?: 'up' | 'down';
  /** Custom Bezier control-point offsets in staff spaces (`ENG-SLUR`). */
  bezierOffsets?: SlurControlOffsets;
}
