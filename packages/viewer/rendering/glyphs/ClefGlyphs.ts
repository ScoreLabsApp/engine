/**
 * Clef rendering functions.
 */
import { Clef } from '../../models/types';
import { SMUFL } from './smufl';

/**
 * How big a clef is, and where it sits.
 *
 * Engraved clefs have conventional heights measured in staff spaces: a G clef spans about
 * seven of them — roughly a third of it below the staff and the rest reaching well above —
 * and an F clef about three and a half, from the top line down toward the second. Ours were
 * drawn at 79% and 86% of those, which reads as timid beside any published score and is most
 * obvious on a grand staff, where the treble is undersized more than the bass.
 *
 * Each path is scaled from *its own* measured extent to the target height, rather than from a
 * nominal unit that never matched it. The two numbers below come from the path data in this
 * file; they are bounding boxes over the curve control points, so they overshoot the true
 * outline very slightly, which is the safe direction for reserving space.
 *
 * Both paths put their origin on their defining line — the G line for the treble, the F line
 * for the bass — so scaling about that origin keeps the clef anchored where it belongs.
 */
const TREBLE_PATH_HEIGHT = 69.8; // y from -43.2 to 26.6
const TREBLE_PATH_WIDTH = 24.7;
const BASS_PATH_HEIGHT = 32.2; // y from -10.2 to 22.0
const BASS_PATH_WIDTH = 27.8;

/** Conventional heights, in staff spaces. */
export const TREBLE_CLEF_HEIGHT = 7.0;
export const BASS_CLEF_HEIGHT = 3.5;

/**
 * The scale that draws a treble clef at its conventional height. The 8va-bassa variant shares
 * it: its G clef is the same shape, with the 8 hanging below.
 */
export function trebleClefScale(staffLineSpacing: number, scaleFactor = 1): number {
  return ((staffLineSpacing * TREBLE_CLEF_HEIGHT) / TREBLE_PATH_HEIGHT) * scaleFactor;
}

/** The same for the bass clef and its 8va-bassa variant. */
export function bassClefScale(staffLineSpacing: number, scaleFactor = 1): number {
  return ((staffLineSpacing * BASS_CLEF_HEIGHT) / BASS_PATH_HEIGHT) * scaleFactor;
}

/** Drawn width of each clef, for the layout to reserve. */
export function trebleClefDrawnWidth(staffLineSpacing: number, scaleFactor = 1): number {
  return TREBLE_PATH_WIDTH * trebleClefScale(staffLineSpacing, scaleFactor);
}

export function bassClefDrawnWidth(staffLineSpacing: number, scaleFactor = 1): number {
  return BASS_PATH_WIDTH * bassClefScale(staffLineSpacing, scaleFactor);
}

/**
 * Draw a treble clef (G-clef)
 */
export function drawTrebleClef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  yOffsetFactor: number = -1.0,
  scaleFactor: number = 1.0,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const scale = trebleClefScale(staffLineSpacing, scaleFactor);
  const offsetX = x + 0.2 * staffLineSpacing;
  const offsetY = y + staffLineSpacing * yOffsetFactor;

  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(16.8, -41.3);
  ctx.quadraticCurveTo(17.85, -39.35, 18.65, -36.5);
  ctx.quadraticCurveTo(19.45, -33.75, 19.55, -31.35);
  ctx.quadraticCurveTo(19.3, -22.85, 12.95, -16.4);
  ctx.lineTo(14.25, -9.7);
  ctx.lineTo(15.8, -9.85);
  ctx.quadraticCurveTo(19.7, -9.75, 22.1, -6.9);
  ctx.quadraticCurveTo(24.45, -4.05, 24.5, -0.1);
  ctx.quadraticCurveTo(24.45, 3.15, 22.7, 5.45);
  ctx.quadraticCurveTo(20.95, 7.8, 18.05, 9.2);
  ctx.lineTo(19.7, 17.3);
  ctx.lineTo(19.8, 19.15);
  ctx.quadraticCurveTo(19.6, 25.45, 12.95, 26.35);
  ctx.quadraticCurveTo(10.35, 26.6, 8.1, 25.05);
  ctx.quadraticCurveTo(5.85, 23.5, 5.45, 20.8);
  ctx.quadraticCurveTo(5.35, 18.9, 6.35, 17.4);
  ctx.quadraticCurveTo(7.4, 15.95, 9.2, 15.65);
  ctx.quadraticCurveTo(10.8, 15.5, 12, 16.65);
  ctx.quadraticCurveTo(13.2, 17.75, 13.3, 19.45);
  ctx.quadraticCurveTo(13.25, 21.75, 11.75, 22.6);
  ctx.quadraticCurveTo(10.25, 23.5, 9.2, 23.25);
  ctx.quadraticCurveTo(9.4, 24.25, 10.65, 24.7);
  ctx.lineTo(12.85, 25);
  ctx.quadraticCurveTo(18.35, 24.15, 18.45, 19.05);
  ctx.quadraticCurveTo(18.5, 17.7, 18.15, 16.15);
  ctx.lineTo(16.75, 9.75);
  ctx.lineTo(13.15, 10.3);
  ctx.quadraticCurveTo(7.85, 10.15, 4.2, 6.4);
  ctx.quadraticCurveTo(0.55, 2.65, 0, -3.15);
  ctx.quadraticCurveTo(-0.2, -8.95, 3.25, -13.5);
  ctx.quadraticCurveTo(6.7, -18, 10.6, -21.7);
  ctx.quadraticCurveTo(9.45, -26.05, 9.4, -30.55);
  ctx.quadraticCurveTo(9.4, -33.6, 10.75, -37.6);
  ctx.quadraticCurveTo(12.1, -41.65, 14.9, -43);
  ctx.quadraticCurveTo(15.75, -43.2, 16.8, -41.3);
  ctx.moveTo(15.65, -37.1);
  ctx.quadraticCurveTo(13.2, -36.35, 12.15, -33.25);
  ctx.quadraticCurveTo(11.1, -30.2, 11.05, -27.75);
  ctx.quadraticCurveTo(11.1, -25.2, 11.75, -22.8);
  ctx.quadraticCurveTo(14.2, -24.85, 16.05, -27.95);
  ctx.quadraticCurveTo(17.85, -31.1, 17.8, -34.55);
  ctx.quadraticCurveTo(17.8, -35.55, 17.25, -36.3);
  ctx.quadraticCurveTo(16.7, -37.05, 15.65, -37.1);
  ctx.moveTo(11.05, -2.85);
  ctx.quadraticCurveTo(9.85, -1.35, 9.85, 0.55);
  ctx.quadraticCurveTo(10.1, 3.7, 12.95, 4.9);
  ctx.lineTo(13.25, 5.3);
  ctx.lineTo(12.7, 5.7);
  ctx.quadraticCurveTo(10.4, 4.85, 8.95, 2.9);
  ctx.quadraticCurveTo(7.5, 0.9, 7.5, -1.65);
  ctx.quadraticCurveTo(7.6, -4.2, 9.2, -6.35);
  ctx.quadraticCurveTo(10.8, -8.45, 13.1, -9.35);
  ctx.lineTo(11.9, -15.4);
  ctx.quadraticCurveTo(8.55, -12.6, 5.85, -9.05);
  ctx.quadraticCurveTo(3.15, -5.55, 2.95, -0.95);
  ctx.quadraticCurveTo(3.1, 3.8, 6.25, 6.4);
  ctx.quadraticCurveTo(9.45, 9.05, 13.95, 8.9);
  ctx.lineTo(16.55, 8.4);
  ctx.lineTo(13.95, -4.9);
  ctx.quadraticCurveTo(12.2, -4.35, 11.05, -2.85);
  ctx.moveTo(15.15, -5.05);
  ctx.lineTo(17.8, 8);
  ctx.quadraticCurveTo(21.7, 5.85, 21.75, 1.3);
  ctx.quadraticCurveTo(21.5, -1.55, 19.7, -3.25);
  ctx.quadraticCurveTo(17.9, -5, 15.15, -5.05);
  ctx.fill('evenodd');
  ctx.restore();
}

/**
 * Draw a tenor voice clef (treble clef with 8 below)
 */
export function drawTreble8vaBassaClef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  yOffsetFactor: number = -1.0,
  scaleFactor: number = 1.0,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const scale = trebleClefScale(staffLineSpacing, scaleFactor);
  const offsetX = x + 0.5 * staffLineSpacing; // Shifted right for more padding
  const offsetY = y + staffLineSpacing * yOffsetFactor;

  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  const path = new Path2D(
    'M16.8,-41.3Q17.85,-39.35 18.65,-36.5Q19.45,-33.75 19.55,-31.35Q19.3,-22.85 12.95,-16.4L14.25,-9.7L15.8,-9.85Q19.7,-9.75 22.1,-6.9Q24.45,-4.05 24.5,-0.1Q24.45,3.15 22.7,5.45Q20.95,7.8 18.05,9.2L19.7,17.3L19.8,19.15Q19.65,23.4 16.6,25.2L15.55,25.7L15.35,25.8L16.15,26.2L16.35,26.35Q17.6,27.35 17.55,28.9Q17.4,29.95 16.65,30.6L14.95,31.65Q16.15,33.05 16.3,34.45Q16.25,36.35 14.75,37.1Q13.25,37.9 11.6,37.9Q10.15,37.9 8.7,37.05Q7.25,36.2 7.15,34.5Q7.25,33.2 8.35,32.35Q9.45,31.55 10.6,31.15Q9.55,29.95 9.5,28.45Q9.65,27 10.8,26.25L9.25,25.7L8.1,25.05Q5.85,23.5 5.45,20.8Q5.35,18.9 6.35,17.4Q7.4,15.95 9.2,15.65Q10.8,15.5 12,16.65Q13.2,17.75 13.3,19.45Q13.25,21.75 11.75,22.6Q10.25,23.5 9.2,23.25Q9.4,24.25 10.65,24.7L12.85,25Q18.35,24.15 18.45,19.05Q18.5,17.7 18.15,16.15L16.75,9.75L13.15,10.3Q7.85,10.15 4.2,6.4Q0.55,2.65 0,-3.15Q-0.2,-8.95 3.25,-13.5Q6.7,-18 10.6,-21.7Q9.45,-26.05 9.4,-30.55Q9.4,-33.6 10.75,-37.6Q12.1,-41.65 14.9,-43Q15.75,-43.2 16.8,-41.3M17.25,-36.3Q16.7,-37.05 15.65,-37.1Q13.2,-36.35 12.15,-33.25Q11.1,-30.2 11.05,-27.75Q11.1,-25.2 11.75,-22.8Q14.2,-24.85 16.05,-27.95Q17.85,-31.1 17.8,-34.55Q17.8,-35.55 17.25,-36.3M2.95,-0.95Q3.1,3.8 6.25,6.4Q9.45,9.05 13.95,8.9L16.55,8.4L13.95,-4.9Q12.2,-4.35 11.05,-2.85Q9.85,-1.35 9.85,0.55Q10.1,3.7 12.95,4.9L13.25,5.3L12.7,5.7Q10.4,4.85 8.95,2.9Q7.5,0.9 7.5,-1.65Q7.6,-4.2 9.2,-6.35Q10.8,-8.45 13.1,-9.35L11.9,-15.4Q8.55,-12.6 5.85,-9.05Q3.15,-5.55 2.95,-0.95M15.15,-5.05L17.8,8Q21.7,5.85 21.75,1.3Q21.5,-1.55 19.7,-3.25Q17.9,-5 15.15,-5.05M15.45,27Q14.95,26.35 14.15,26.2L14,26.2L13.9,26.2L12.95,26.35L12.85,26.35Q12.15,26.7 11.9,27.6Q12,28.8 12.85,29.65L14.4,31.2Q15.7,30.35 16,28.75Q16.1,27.8 15.45,27M11,31.65Q9,32.6 8.85,34.75Q8.9,35.85 9.75,36.45Q10.65,37.05 11.6,37.1Q12.5,37.1 13.2,36.7Q13.95,36.25 13.8,35.45Q13.55,34.3 12.65,33.35L11,31.65',
  );
  ctx.fill(path, 'evenodd');
  ctx.restore();
}

/**
 * Draw a bass clef (F-clef)
 */
export function drawBassClef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  yOffset: number = 1.0,
  scaleFactor: number = 1.0,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const scale = bassClefScale(staffLineSpacing, scaleFactor);
  const offsetY = y - staffLineSpacing * yOffset;

  ctx.translate(x, offsetY);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(6.8, -8.15);
  ctx.lineTo(4.75, -7);
  ctx.quadraticCurveTo(4, -6.2, 3.55, -5.2);
  ctx.quadraticCurveTo(3.1, -4.2, 4.5, -3.9);
  ctx.lineTo(6.1, -4.25);
  ctx.quadraticCurveTo(7.75, -4.35, 8.8, -3.4);
  ctx.quadraticCurveTo(9.9, -2.4, 9.95, -1);
  ctx.quadraticCurveTo(9.9, 0.4, 8.85, 1.5);
  ctx.quadraticCurveTo(7.8, 2.6, 5.9, 2.65);
  ctx.quadraticCurveTo(3.9, 2.65, 2.5, 1.45);
  ctx.quadraticCurveTo(1.15, 0.3, 1.05, -1.55);
  ctx.quadraticCurveTo(1, -3.6, 2.15, -5.45);
  ctx.quadraticCurveTo(3.3, -7.25, 5.25, -8.35);
  ctx.quadraticCurveTo(6.35, -9, 8, -9.5);
  ctx.lineTo(10.9, -10);
  ctx.quadraticCurveTo(14.7, -10.25, 18.25, -7.5);
  ctx.quadraticCurveTo(20.05, -6.05, 20.85, -4.5);
  ctx.quadraticCurveTo(21.6, -2.95, 21.85, -0.5);
  ctx.quadraticCurveTo(22.1, 3.2, 19.8, 7.2);
  ctx.quadraticCurveTo(17.55, 11.15, 14.5, 13.65);
  ctx.lineTo(7.85, 18.05);
  ctx.lineTo(0.25, 22);
  ctx.lineTo(0, 21.15);
  ctx.lineTo(7.85, 15.65);
  ctx.quadraticCurveTo(11.1, 13.05, 13.65, 8.75);
  ctx.quadraticCurveTo(14.8, 6.75, 15.5, 4.25);
  ctx.quadraticCurveTo(16.25, 1.8, 16.25, -0.35);
  ctx.quadraticCurveTo(16.4, -3.55, 15.3, -5.75);
  ctx.quadraticCurveTo(14.55, -7.15, 13.1, -8);
  ctx.quadraticCurveTo(11.55, -8.9, 9.55, -8.75);
  ctx.lineTo(6.8, -8.15);
  ctx.moveTo(25.65, -6.85);
  ctx.quadraticCurveTo(27.7, -6.6, 27.8, -4.7);
  ctx.quadraticCurveTo(27.7, -2.75, 25.65, -2.5);
  ctx.quadraticCurveTo(23.5, -2.75, 23.45, -4.7);
  ctx.quadraticCurveTo(23.5, -6.6, 25.65, -6.85);
  ctx.moveTo(27.8, 4.05);
  ctx.quadraticCurveTo(27.7, 6, 25.65, 6.25);
  ctx.quadraticCurveTo(23.5, 6, 23.45, 4.05);
  ctx.quadraticCurveTo(23.5, 2.15, 25.65, 1.9);
  ctx.quadraticCurveTo(27.7, 2.15, 27.8, 4.05);
  ctx.fill('evenodd');
  ctx.restore();
}

/**
 * Draw an octave bass clef (F-clef with 8 below)
 */
export function drawBass8vaBassaClef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  yOffset: number = 1.0,
  scaleFactor: number = 1.0,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const scale = bassClefScale(staffLineSpacing, scaleFactor);
  const offsetY = y - staffLineSpacing * yOffset;

  ctx.translate(x, offsetY);
  ctx.scale(scale, scale);
  const path = new Path2D(
    'M6.8,-8.15L4.75,-7Q4,-6.2 3.55,-5.2Q3.1,-4.2 4.5,-3.9L6.1,-4.25Q7.75,-4.35 8.8,-3.4Q9.9,-2.4 9.95,-1Q9.9,0.4 8.85,1.5Q7.8,2.6 5.9,2.65Q3.9,2.65 2.5,1.45Q1.15,0.3 1.05,-1.55Q1,-3.6 2.15,-5.45Q3.3,-7.25 5.25,-8.35Q6.35,-9 8,-9.5L10.9,-10Q14.7,-10.25 18.25,-7.5Q20.05,-6.05 20.85,-4.5Q21.6,-2.95 21.85,-0.5Q22.1,3.2 19.8,7.2Q17.55,11.15 14.5,13.65L7.85,18.05L0.25,22L0,21.15L7.85,15.65Q11.1,13.05 13.65,8.75Q14.8,6.75 15.5,4.25Q16.25,1.8 16.25,-0.35Q16.4,-3.55 15.3,-5.75Q14.55,-7.15 13.1,-8Q11.55,-8.9 9.55,-8.75L6.8,-8.15M25.65,-6.85Q27.7,-6.6 27.8,-4.7Q27.7,-2.75 25.65,-2.5Q23.5,-2.75 23.45,-4.7Q23.5,-6.6 25.65,-6.85M27.8,4.05Q27.7,6 25.65,6.25Q23.5,6 23.45,4.05Q23.5,2.15 25.65,1.9Q27.7,2.15 27.8,4.05M9.25,22.6L10.25,22.4Q11.15,22.2 12.55,22.75Q13.95,23.3 14.35,24.8L14.55,26.1Q14.4,27.15 13.65,27.8L11.95,28.85Q13.15,30.25 13.3,31.65Q13.25,33.55 11.75,34.3L9.6,35.05L8.6,35.1Q7.15,35.1 5.7,34.25Q4.3,33.45 4.15,31.85L4.15,31.7Q4.25,30.4 5.35,29.55Q6.45,28.75 7.6,28.35Q6.55,27.15 6.5,25.65Q6.65,24.2 7.8,23.45L7.75,23.45L8.6,22.85L9.25,22.6M11.15,23.4L11,23.4L10.7,23.4L10.2,23.4L9.55,23.65Q9.15,23.9 8.9,24.8Q9,26 9.85,26.85L11.4,28.4Q12.7,27.55 13,25.95L13.05,25.45L12.9,24.8Q12.75,24.2 12.05,23.85L11.15,23.4M10.8,32.65Q10.55,31.5 9.65,30.55L8,28.85Q6.05,29.8 5.85,31.85L5.85,31.95Q5.9,33.05 6.75,33.65Q7.65,34.25 8.6,34.3L9.6,34.15L10.2,33.9Q10.95,33.45 10.8,32.65',
  );
  ctx.fill(path, 'evenodd');
  ctx.restore();
}

/**
 * Draw a C-clef (Alto/Tenor)
 */
export function drawCClef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  staffPosition: number, // 0 for Alto, 2 for Tenor
  scaleFactor: number = 1.0,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const ls = staffLineSpacing;
  // Calculate scale: Path is roughly -20 to 20 vertical (40 units).
  // We want it to cover roughly 4 spaces (4 * ls).
  // So 40 * scale = 4 * ls => scale = ls / 10.
  const scale = (ls / 10) * scaleFactor;

  const centerY = y - (staffPosition * ls * scaleFactor) / 2;

  ctx.translate(x, centerY);
  ctx.scale(scale, scale);

  const path = new Path2D(
    'M18.25,-20Q22.2,-19.95 24.6,-17.4Q26.9,-14.8 26.95,-10.5Q26.9,-7.05 24.95,-4.65Q23,-2.25 19.55,-1.9Q17.7,-1.7 15.35,-2.65L13.5,0.3L15.35,3.25Q17.7,2.3 19.55,2.5Q23,2.9 24.95,5.25Q26.9,7.65 27,11.1Q26.9,15.4 24.6,17.95Q22.2,20.55 18.25,20.6Q15.8,20.65 13.45,19.5Q11.1,18.45 10.95,15.7Q10.95,14.5 11.7,13.6Q12.45,12.75 13.6,12.7Q16.1,12.8 16.35,15.2Q16.25,16.5 15.5,17.1Q14.8,17.7 14.7,18.2Q14.75,18.9 15.6,19.15L17.05,19.4Q20.2,19.2 21,16.7Q21.85,14.2 21.65,11.6Q21.8,9.3 21.2,6.65Q20.65,4.05 17.7,4.05Q15.7,4.35 14.65,6.05Q13.65,7.8 13.45,9.7L13.35,9.7Q13,7.65 11.95,4.95Q10.8,2.25 8.6,0.65L8.6,20.6L7.05,20.6L7.05,-20L8.6,-20L8.6,-0.05Q10.8,-1.6 11.9,-4.35Q13,-7.1 13.35,-9.05L13.45,-9.05Q13.65,-7.2 14.65,-5.45Q15.7,-3.75 17.7,-3.45Q20.7,-3.45 21.25,-6.2Q21.8,-8.9 21.65,-11.25Q21.85,-14.05 21,-16.2Q20.2,-18.4 17.05,-18.75L15.6,-18.6Q14.75,-18.35 14.7,-17.6Q14.8,-17.15 15.5,-16.55Q16.25,-15.95 16.35,-14.65Q16.1,-12.25 13.6,-12.2Q11.15,-12.5 10.95,-15.15Q11.1,-17.9 13.45,-19Q15.85,-20.05 18.25,-20M4.7,-20L4.7,20.6L0,20.6L0,-20L4.7,-20',
  );

  ctx.fill(path);
  ctx.restore();
}

/**
 * Draw a percussion clef (neutral clef)
 */
export function drawPercussionClef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  scaleFactor: number = 1.0,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const ls = staffLineSpacing;

  ctx.fillRect(
    x + 0.41 * ls * scaleFactor,
    y - ls * scaleFactor,
    ls * 0.4 * scaleFactor,
    ls * 2 * scaleFactor,
  );
  ctx.fillRect(
    x + (0.41 * ls + ls * 0.7) * scaleFactor,
    y - ls * scaleFactor,
    ls * 0.4 * scaleFactor,
    ls * 2 * scaleFactor,
  );

  ctx.restore();
}

/**
 * The music font's clef, and the staff line it hangs from.
 *
 * A SMuFL clef is drawn with its baseline on the line it names: the G clef's curl encircles
 * the G line, the F clef's two dots sit astride the F line, and a C clef is centred on the line
 * it points at. So the vertical placement is not a fudge factor per clef — it is the offset
 * from the middle line to that clef's own line, in staff spaces, and the glyph does the rest.
 *
 * Returns `undefined` for a clef the font should not draw, leaving the hand-drawn path in
 * charge — a chord chart draws none at all, and tablature's is a lettered block this does not
 * try to match.
 */
export function clefGlyph(clef: Clef): { glyph: string; lineOffset: number } | undefined {
  switch (clef) {
    case Clef.Treble:
      // The G line is the second from the bottom: one space below the middle.
      return { glyph: SMUFL.gClef, lineOffset: 1 };
    case Clef.FrenchViolin:
      // French violin clef: G clef on the bottom line (two spaces below the middle).
      return { glyph: SMUFL.gClef, lineOffset: 2 };
    case Clef.Treble8vaBassa:
      return { glyph: SMUFL.gClef8vb, lineOffset: 1 };
    case Clef.Treble8vaAlta:
      return { glyph: SMUFL.gClef8va, lineOffset: 1 };
    case Clef.Treble15maAlta:
      return { glyph: SMUFL.gClef15ma, lineOffset: 1 };
    case Clef.Bass:
      // The F line is the second from the top: one space above the middle.
      return { glyph: SMUFL.fClef, lineOffset: -1 };
    case Clef.Bass8vaBassa:
      return { glyph: SMUFL.fClef8vb, lineOffset: -1 };
    case Clef.Bass8vaAlta:
      return { glyph: SMUFL.fClef8va, lineOffset: -1 };
    case Clef.Bass15maBassa:
      return { glyph: SMUFL.fClef15mb, lineOffset: -1 };
    case Clef.Soprano:
      // Middle C on the bottom (1st) line: two spaces below the middle.
      return { glyph: SMUFL.cClef, lineOffset: 2 };
    case Clef.MezzoSoprano:
      // Middle C on the 2nd line: one space below the middle.
      return { glyph: SMUFL.cClef, lineOffset: 1 };
    case Clef.Alto:
      // Middle C on the middle line, which is what makes the alto clef the alto clef.
      return { glyph: SMUFL.cClef, lineOffset: 0 };
    case Clef.Tenor:
      // The same glyph, moved up a space so middle C lands on the fourth line.
      return { glyph: SMUFL.cClef, lineOffset: -1 };
    case Clef.Baritone:
      // Middle C on the top (5th) line: two spaces above the middle.
      return { glyph: SMUFL.cClef, lineOffset: -2 };
    case Clef.Percussion:
      return { glyph: SMUFL.unpitchedPercussionClef, lineOffset: 0 };
    default:
      return undefined;
  }
}

/** Where a clef's glyph is drawn, given the staff's middle line. */
export function clefBaselineY(clef: Clef, middleY: number, staffLineSpacing: number): number {
  const mapped = clefGlyph(clef);
  return mapped ? middleY + mapped.lineOffset * staffLineSpacing : middleY;
}
