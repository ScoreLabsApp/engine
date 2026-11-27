import { PreMeasure, isSymbolicTimeSignature } from '../models';
import { keySignatureAccidentalCount } from '../models/types';
import { LayoutConfig } from './LayoutConfig';
import { getClefWidth, getKeySignatureWidth, timeSignatureDrawnWidth } from './LayoutUtils';

/**
 * Layout information for the "pre-measure" area (clef, key, time signature).
 */
export interface PreMeasureLayout {
  preMeasure: PreMeasure;
  x: number; // Usually 0 or left margin relative to staff
  width: number;
  clefX?: number;
  keySigX?: number;
  timeSigX?: number;
}

/**
 * Calculate the pre-measure layout (clef, key, time signature)
 */
export function calculatePreMeasureLayout(
  preMeasure: PreMeasure,
  x: number,
  config: LayoutConfig,
  maxClefWidth: number = 0,
  maxKeySigWidth: number = 0,
  maxTimeSigWidth: number = 0,
): PreMeasureLayout {
  const { staffLineSpacing } = config;
  let currentX = x;

  // 1. Clef
  let clefX: number | undefined;

  if (config.scoreType !== 'chordChart' && (maxClefWidth > 0 || preMeasure.clef)) {
    currentX += config.clefLeftPadding;
    if (preMeasure.clef) {
      clefX = currentX;
    }
    currentX += maxClefWidth || getClefWidth(preMeasure.clef!, config);
  }

  // 2. Key Signature
  let keySigX: number | undefined;

  // A change *to* the open key prints nothing but naturals, so the slot has to exist for a
  // signature of zero sharps too whenever there is something to cancel.
  const cancelKey = preMeasure.cancelKeySignature;
  const hasSignatureToDraw =
    !!preMeasure.keySignature &&
    (keySignatureAccidentalCount(preMeasure.keySignature) !== 0 ||
      keySignatureAccidentalCount(cancelKey) !== 0);

  // A chord chart has no staff to hang the sharps and flats on, so, like the clef, no key
  // signature: the chords name the key.
  if (config.scoreType !== 'chordChart' && (maxKeySigWidth > 0 || hasSignatureToDraw)) {
    currentX += config.clefKeySignatureSpacing;
    if (hasSignatureToDraw) {
      keySigX = currentX;
    }
    currentX +=
      maxKeySigWidth ||
      getKeySignatureWidth(preMeasure.keySignature!, config, undefined, 1.0, cancelKey ?? 0);
  }

  // 3. Time Signature
  let timeSigX: number | undefined;

  if ((maxTimeSigWidth > 0 || preMeasure.timeSignature) && !preMeasure.timeSignature?.hidden) {
    const isSymbol = preMeasure.timeSignature
      ? isSymbolicTimeSignature(preMeasure.timeSignature)
      : false;
    const drawnW = preMeasure.timeSignature
      ? timeSignatureDrawnWidth(preMeasure.timeSignature, staffLineSpacing)
      : 0;
    // Use a standard padding if we have a time signature or are reserving space for one
    currentX += 1.5 * staffLineSpacing;
    if (preMeasure.timeSignature) {
      timeSigX = currentX;
    }
    currentX += maxTimeSigWidth || Math.max((isSymbol ? 2.5 : 3.5) * staffLineSpacing, drawnW);
  }

  // Add some final padding before the measure begins
  currentX += 1.0 * staffLineSpacing;

  return {
    preMeasure,
    x,
    width: currentX - x,
    clefX,
    keySigX,
    timeSigX,
  };
}
