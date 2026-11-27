/**
 * Glyph drawing functions for Roadmap directions (Segno, Coda).
 */
import { isMusicFontReady } from '../musicFont';
import { SMUFL, drawSmuflGlyphCentred, smuflAdvanceSpaces } from './smufl';

const SEGNO_PATH =
  'M22.7,10.1Q22.5,11.9 20.45,12Q18.4,11.9 18.25,10.1Q18.4,8.3 20.45,8.15Q22.5,8.3 22.7,10.1M18.9,0.3L21.4,0.3L12.85,12Q15.7,13.4 18.25,15.4Q20.8,17.45 20.95,20.65Q20.9,23.1 19.1,25.1Q17.35,27.1 14.65,27.2Q12.8,27.2 11.25,26.35Q9.75,25.45 9.35,23.75Q9.3,22.75 10,21.95Q10.7,21.2 11.8,21.25Q13.6,21.1 14.15,23.3Q14.4,24.45 14.9,24.75L16,25Q17.95,24.8 18.25,22.25Q18,19.85 15.2,18.4Q12.45,16.95 10.15,15.95L2.45,26.9L0,26.9L8.3,15.2Q5.45,13.8 2.9,11.75Q0.35,9.75 0.2,6.55Q0.3,4.1 2.05,2.1Q3.8,0.1 6.5,0Q8.35,0 9.9,0.85Q11.45,1.7 11.85,3.4Q11.9,4.45 11.25,5.25Q10.55,6 9.4,6Q7.65,6.1 7.1,3.9Q6.8,2.75 6.35,2.45L5.2,2.2Q3.25,2.4 2.95,4.95Q3.25,7.35 6,8.8Q8.75,10.25 11.05,11.25L18.9,0.3M2.4,15.2Q4.45,15.35 4.65,17.1Q4.45,18.9 2.4,19.05Q0.35,18.9 0.2,17.1Q0.35,15.35 2.4,15.2Z';

const CODA_PATH =
  'M14.2,4.95L14.2,13.6L18.3,13.6Q18.45,11.65 17.8,8.4Q17.4,7.1 16.5,6.05Q15.6,4.95 14.2,4.95M22.5,10.35Q23.2,12.15 23.3,13.6L26.8,13.6L26.8,15.35L23.3,15.35Q23.2,16.65 22.5,18.45Q21.85,20.25 20.95,21.45Q19.15,24.15 14.2,25.3L14.2,28.5L12.15,28.5L12.15,25.3Q7.5,24.15 5.7,21.45Q4.7,20.25 4.1,18.45Q3.4,16.65 3.35,15.35L0,15.35L0,13.6L3.35,13.6Q3.4,12.15 4.1,10.35Q4.7,8.45 5.7,7.3Q7.5,4.5 12.15,3.3L12.15,0.15L14.2,0.15L14.2,3.3Q19.15,4.5 20.95,7.3Q21.85,8.45 22.5,10.35M8.8,8.4Q8.2,11.65 8.25,13.6L12.15,13.6L12.15,4.95Q10.8,4.95 10,6.05Q9.1,7.1 8.8,8.4M8.25,15.35Q8.2,17.15 8.8,20.3Q9.15,21.6 10,22.65Q10.85,23.75 12.15,23.75L12.15,15.35L8.25,15.35ZM14.2,23.75Q15.55,23.75 16.5,22.65Q17.35,21.6 17.8,20.3Q18.45,17.15 18.3,15.35L14.2,15.35L14.2,23.75Z';

let cachedSegnoPath: Path2D | null = null;
let cachedCodaPath: Path2D | null = null;

function getSegnoPath(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedSegnoPath) cachedSegnoPath = new Path2D(SEGNO_PATH);
  return cachedSegnoPath;
}

function getCodaPath(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedCodaPath) cachedCodaPath = new Path2D(CODA_PATH);
  return cachedCodaPath;
}

/**
 * Draw a Segno symbol at (x, y)
 * Returns the width of the drawn symbol
 */
export function drawSegno(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ls: number,
  color: string = '#000',
): number {
  if (isMusicFontReady()) {
    drawSmuflGlyphCentred(ctx, SMUFL.segno, x + segnoWidth(ls) / 2, y, ls, { color });
    return segnoWidth(ls);
  }

  const path = getSegnoPath();
  if (!path) return 0;

  const targetHeight = ls * 2.2;
  const scale = targetHeight / 27.2;
  const width = 22.7 * scale;

  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(x, y - targetHeight * 0.5);
  ctx.scale(scale, scale);
  ctx.fill(path);
  ctx.restore();

  return width;
}

/** How wide the segno glyph will be, without drawing it. */
export function segnoWidth(ls: number): number {
  if (isMusicFontReady()) return smuflAdvanceSpaces(SMUFL.segno) * ls;
  return 22.7 * ((ls * 2.2) / 27.2);
}

/** How wide the coda glyph will be, without drawing it. */
export function codaWidth(ls: number): number {
  if (isMusicFontReady()) return smuflAdvanceSpaces(SMUFL.coda) * ls;
  return 26.8 * ((ls * 2.2) / 28.5);
}

/**
 * Draw a Coda symbol at (x, y)
 * Returns the width of the drawn symbol
 */
export function drawCoda(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ls: number,
  color: string = '#000',
): number {
  if (isMusicFontReady()) {
    drawSmuflGlyphCentred(ctx, SMUFL.coda, x + codaWidth(ls) / 2, y, ls, { color });
    return codaWidth(ls);
  }

  const path = getCodaPath();
  if (!path) return 0;

  const targetHeight = ls * 2.2;
  const scale = targetHeight / 28.5;
  const width = 26.8 * scale;

  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(x, y - targetHeight * 0.5);
  ctx.scale(scale, scale);
  ctx.fill(path);
  ctx.restore();

  return width;
}
