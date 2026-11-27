import {
  DEFAULT_LAYOUT_CONFIG,
  LayoutConfig,
  resolveLayoutConfig,
} from '../../layouts/LayoutConfig';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { getActiveMusicFontFamily } from '../../rendering/glyphs/smufl';
import { ensureMusicFont } from '../../rendering/musicFont';

export interface ImageExportOptions {
  format: 'png' | 'svg';
  /** 0-based page index when exporting a full page (default: 0). */
  pageIndex?: number;
  /** Optional 0-based inclusive measure range for cropped excerpt export. */
  fromMeasure?: number;
  toMeasure?: number;
  /** Pixel scale factor for PNG export (1 = 96dpi, 2 = 192dpi, 3 = 288dpi). Default: 2. */
  scale?: number;
  /** Transparent background instead of white paper. Default: false. */
  transparent?: boolean;
  /** Auto-trim outer whitespace around the score or excerpt. Default: true. */
  autoCrop?: boolean;
  /** Padding in CSS pixels kept around auto-cropped content. Default: 24. */
  padding?: number;
}

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n: number): string {
  return Number.isFinite(n) ? Number(n.toFixed(2)).toString() : '0';
}

interface SvgState {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  lineDash: number[];
  transform: string;
}

/**
 * Lightweight zero-dependency Canvas2D-to-SVG recording proxy.
 * Captures paths, rectangles, lines, arcs, and SMuFL/text glyphs emitted by `ScoreRenderer`
 * into crisp, scalable vector SVG markup.
 */
class SvgRecordingContext {
  private readonly elements: string[] = [];
  private readonly stateStack: SvgState[] = [];
  private state: SvgState = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '16px serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineDash: [],
    transform: '',
  };

  private pathParts: string[] = [];
  private measureCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.measureCtx =
      typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  }

  get fillStyle(): string {
    return this.state.fillStyle;
  }

  set fillStyle(v: string) {
    if (typeof v === 'string') this.state.fillStyle = v;
  }

  get strokeStyle(): string {
    return this.state.strokeStyle;
  }

  set strokeStyle(v: string) {
    if (typeof v === 'string') this.state.strokeStyle = v;
  }

  get lineWidth(): number {
    return this.state.lineWidth;
  }

  set lineWidth(v: number) {
    this.state.lineWidth = v;
  }

  get lineCap(): CanvasLineCap {
    return this.state.lineCap;
  }

  set lineCap(v: CanvasLineCap) {
    this.state.lineCap = v;
  }

  get lineJoin(): CanvasLineJoin {
    return this.state.lineJoin;
  }

  set lineJoin(v: CanvasLineJoin) {
    this.state.lineJoin = v;
  }

  get globalAlpha(): number {
    return this.state.globalAlpha;
  }

  set globalAlpha(v: number) {
    this.state.globalAlpha = v;
  }

  get font(): string {
    return this.state.font;
  }

  set font(v: string) {
    this.state.font = v;
  }

  get textAlign(): CanvasTextAlign {
    return this.state.textAlign;
  }

  set textAlign(v: CanvasTextAlign) {
    this.state.textAlign = v;
  }

  get textBaseline(): CanvasTextBaseline {
    return this.state.textBaseline;
  }

  set textBaseline(v: CanvasTextBaseline) {
    this.state.textBaseline = v;
  }

  save(): void {
    this.stateStack.push({ ...this.state, lineDash: [...this.state.lineDash] });
  }

  restore(): void {
    const prev = this.stateStack.pop();
    if (prev) this.state = prev;
  }

  translate(x: number, y: number): void {
    this.state.transform += ` translate(${fmt(x)},${fmt(y)})`;
  }

  scale(x: number, y: number): void {
    this.state.transform += ` scale(${fmt(x)},${fmt(y)})`;
  }

  rotate(rad: number): void {
    this.state.transform += ` rotate(${fmt((rad * 180) / Math.PI)})`;
  }

  setTransform(): void {
    this.state.transform = '';
  }

  setLineDash(segments: number[]): void {
    this.state.lineDash = [...segments];
  }

  getLineDash(): number[] {
    return [...this.state.lineDash];
  }

  beginPath(): void {
    this.pathParts = [];
  }

  closePath(): void {
    this.pathParts.push('Z');
  }

  moveTo(x: number, y: number): void {
    this.pathParts.push(`M${fmt(x)} ${fmt(y)}`);
  }

  lineTo(x: number, y: number): void {
    this.pathParts.push(`L${fmt(x)} ${fmt(y)}`);
  }

  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void {
    this.pathParts.push(`C${fmt(cp1x)} ${fmt(cp1y)},${fmt(cp2x)} ${fmt(cp2y)},${fmt(x)} ${fmt(y)}`);
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    this.pathParts.push(`Q${fmt(cpx)} ${fmt(cpy)},${fmt(x)} ${fmt(y)}`);
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.pathParts.push(`M${fmt(x)} ${fmt(y)}h${fmt(w)}v${fmt(h)}h${fmt(-w)}Z`);
  }

  roundRect(x: number, y: number, w: number, h: number): void {
    this.rect(x, y, w, h);
  }

  arc(x: number, y: number, r: number, startAngle: number, endAngle: number, ccw = false): void {
    const full = Math.abs(endAngle - startAngle) >= Math.PI * 2 - 1e-4;

    if (full) {
      this.pathParts.push(
        `M${fmt(x - r)} ${fmt(y)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x + r)} ${fmt(y)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x - r)} ${fmt(y)}`,
      );
      return;
    }

    const sx = x + r * Math.cos(startAngle);
    const sy = y + r * Math.sin(startAngle);
    const ex = x + r * Math.cos(endAngle);
    const ey = y + r * Math.sin(endAngle);
    const delta = ccw ? startAngle - endAngle : endAngle - startAngle;
    const largeArc = ((delta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) > Math.PI ? 1 : 0;
    const sweep = ccw ? 0 : 1;

    this.pathParts.push(
      `${this.pathParts.length === 0 ? 'M' : 'L'}${fmt(sx)} ${fmt(sy)}A${fmt(r)} ${fmt(r)} 0 ${largeArc} ${sweep} ${fmt(ex)} ${fmt(ey)}`,
    );
  }

  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void {
    const deg = (rotation * 180) / Math.PI;
    const full = Math.abs(endAngle - startAngle) >= Math.PI * 2 - 1e-4;

    if (full) {
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      const x1 = x - rx * cos;
      const y1 = y - rx * sin;
      const x2 = x + rx * cos;
      const y2 = y + rx * sin;
      this.pathParts.push(
        `M${fmt(x1)} ${fmt(y1)}A${fmt(rx)} ${fmt(ry)} ${fmt(deg)} 1 0 ${fmt(x2)} ${fmt(y2)}A${fmt(rx)} ${fmt(ry)} ${fmt(deg)} 1 0 ${fmt(x1)} ${fmt(y1)}`,
      );
    }
  }

  private commonAttrs(): string {
    const t = this.state.transform.trim();
    const alpha = this.state.globalAlpha < 0.999 ? ` opacity="${fmt(this.state.globalAlpha)}"` : '';

    return `${t ? ` transform="${t}"` : ''}${alpha}`;
  }

  fill(): void {
    if (this.pathParts.length === 0) return;
    this.elements.push(
      `<path d="${this.pathParts.join('')}" fill="${escapeXml(this.state.fillStyle)}" stroke="none"${this.commonAttrs()}/>`,
    );
  }

  stroke(): void {
    if (this.pathParts.length === 0) return;
    const dash =
      this.state.lineDash.length > 0
        ? ` stroke-dasharray="${this.state.lineDash.map(fmt).join(',')}"`
        : '';
    this.elements.push(
      `<path d="${this.pathParts.join('')}" fill="none" stroke="${escapeXml(this.state.strokeStyle)}" stroke-width="${fmt(this.state.lineWidth)}" stroke-linecap="${this.state.lineCap}" stroke-linejoin="${this.state.lineJoin}"${dash}${this.commonAttrs()}/>`,
    );
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.elements.push(
      `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" fill="${escapeXml(this.state.fillStyle)}"${this.commonAttrs()}/>`,
    );
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    this.elements.push(
      `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" fill="none" stroke="${escapeXml(this.state.strokeStyle)}" stroke-width="${fmt(this.state.lineWidth)}"${this.commonAttrs()}/>`,
    );
  }

  clearRect(): void {
    // No-op in SVG output.
  }

  clip(): void {
    // No-op in simplified SVG output.
  }

  private textAnchor(): string {
    if (this.state.textAlign === 'center') return 'middle';
    if (this.state.textAlign === 'right' || this.state.textAlign === 'end') return 'end';

    return 'start';
  }

  private dominantBaseline(): string {
    if (this.state.textBaseline === 'middle') return 'central';
    if (this.state.textBaseline === 'top' || this.state.textBaseline === 'hanging')
      return 'hanging';
    if (this.state.textBaseline === 'bottom') return 'text-after-edge';

    return 'alphabetic';
  }

  fillText(text: string, x: number, y: number): void {
    if (!text) return;
    this.elements.push(
      `<text x="${fmt(x)}" y="${fmt(y)}" fill="${escapeXml(this.state.fillStyle)}" text-anchor="${this.textAnchor()}" dominant-baseline="${this.dominantBaseline()}" style="font:${escapeXml(this.state.font)}"${this.commonAttrs()}>${escapeXml(text)}</text>`,
    );
  }

  strokeText(text: string, x: number, y: number): void {
    if (!text) return;
    this.elements.push(
      `<text x="${fmt(x)}" y="${fmt(y)}" fill="none" stroke="${escapeXml(this.state.strokeStyle)}" stroke-width="${fmt(this.state.lineWidth)}" text-anchor="${this.textAnchor()}" dominant-baseline="${this.dominantBaseline()}" style="font:${escapeXml(this.state.font)}"${this.commonAttrs()}>${escapeXml(text)}</text>`,
    );
  }

  measureText(text: string): TextMetrics {
    if (this.measureCtx) {
      this.measureCtx.font = this.state.font;

      return this.measureCtx.measureText(text);
    }

    return { width: text.length * 8 } as TextMetrics;
  }

  toSvgMarkup(crop: CropRect, transparent: boolean): string {
    const fontFamily = getActiveMusicFontFamily();
    const bg = transparent
      ? ''
      : `<rect x="${fmt(crop.x)}" y="${fmt(crop.y)}" width="${fmt(crop.width)}" height="${fmt(crop.height)}" fill="#ffffff"/>`;

    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(crop.width)}" height="${fmt(crop.height)}" viewBox="${fmt(crop.x)} ${fmt(crop.y)} ${fmt(crop.width)} ${fmt(crop.height)}" data-music-font="${escapeXml(fontFamily)}">`,
      bg,
      ...this.elements,
      `</svg>`,
    ]
      .filter(Boolean)
      .join('\n');
  }
}

/**
 * Computes the tight bounding box on a page for an optional measure range (`fromMeasure..toMeasure`).
 */
export function computeExcerptBounds(
  layout: ScoreLayout,
  pageIndex: number,
  fromMeasure?: number,
  toMeasure?: number,
  padding = 24,
): CropRect {
  const page = layout.pages[pageIndex] ?? layout.pages[0];

  if (!page) return { x: 0, y: 0, width: 800, height: 400 };

  if (fromMeasure === undefined || toMeasure === undefined) {
    return { x: 0, y: 0, width: page.width, height: page.height };
  }

  const start = Math.min(fromMeasure, toMeasure);
  const end = Math.max(fromMeasure, toMeasure);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const sys of page.systemLayouts) {
    for (const staff of sys.staffLayouts) {
      for (const m of staff.measureLayouts) {
        if (m.measureIndex < start || m.measureIndex > end) continue;
        minX = Math.min(minX, m.x);
        maxX = Math.max(maxX, m.x + m.width);
        minY = Math.min(minY, sys.y - 24);
        maxY = Math.max(maxY, sys.y + sys.height + 24);
      }
    }
  }

  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: page.width, height: page.height };
  }

  // Include system left margin (clef/key/part label) when the excerpt starts at the system's first bar.
  const x = Math.max(0, minX - padding);
  const y = Math.max(0, minY - padding);
  const right = Math.min(page.width, maxX + padding);
  const bottom = Math.min(page.height, maxY + padding);

  return {
    x,
    y,
    width: Math.max(40, right - x),
    height: Math.max(40, bottom - y),
  };
}

/** Auto-trims outer empty pixels from a rendered canvas while keeping `padding` pixels. */
function trimCanvasWhitespace(
  source: HTMLCanvasElement,
  paddingPx: number,
  transparent: boolean,
): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx) return source;
  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      const isInk = transparent ? a > 8 : a > 8 && (r < 248 || g < 248 || b < 248);

      if (isInk) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return source;

  const cropX = Math.max(0, minX - paddingPx);
  const cropY = Math.max(0, minY - paddingPx);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + paddingPx * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + paddingPx * 2);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  if (!outCtx) return source;

  if (!transparent) {
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, cropW, cropH);
  }
  outCtx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  return out;
}

export class ScoreToImage {
  /**
   * Exports a full score page or a cropped measure excerpt as a high-DPI PNG or vector SVG Blob.
   */
  public static async export(
    score: Score,
    layout: ScoreLayout,
    layoutConfig: LayoutConfig,
    options: ImageExportOptions,
  ): Promise<Blob> {
    const resolved = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      ...score.layoutConfig,
      ...layoutConfig,
    });
    await ensureMusicFont(resolved.musicFont);

    const pageIndex = Math.max(0, Math.min(layout.pages.length - 1, options.pageIndex ?? 0));
    const page = layout.pages[pageIndex];
    if (!page) throw new Error('No page to export');

    const padding = options.padding ?? 24;
    const transparent = options.transparent ?? false;
    const crop = computeExcerptBounds(
      layout,
      pageIndex,
      options.fromMeasure,
      options.toMeasure,
      padding,
    );

    if (options.format === 'svg') {
      const svgCtx = new SvgRecordingContext();
      const renderer = new ScoreRenderer(svgCtx as unknown as CanvasRenderingContext2D, {
        ...resolved,
        theme: 'light',
        showLayoutBreaks: false,
      });
      renderer.render(score, layout, pageIndex);
      const markup = svgCtx.toSvgMarkup(crop, transparent);

      return new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    }

    const scale = Math.max(1, Math.min(4, options.scale ?? 2));
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = Math.round(page.width * scale);
    fullCanvas.height = Math.round(page.height * scale);
    const ctx = fullCanvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context');

    ctx.scale(scale, scale);

    if (!transparent) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, page.width, page.height);
    }

    const renderer = new ScoreRenderer(ctx, {
      ...resolved,
      theme: 'light',
      showLayoutBreaks: false,
    });
    renderer.render(score, layout, pageIndex);

    // Slice the requested excerpt rectangle first.
    let targetCanvas = fullCanvas;

    if (options.fromMeasure !== undefined && options.toMeasure !== undefined) {
      const sliced = document.createElement('canvas');
      sliced.width = Math.round(crop.width * scale);
      sliced.height = Math.round(crop.height * scale);
      const sCtx = sliced.getContext('2d');

      if (sCtx) {
        if (!transparent) {
          sCtx.fillStyle = '#ffffff';
          sCtx.fillRect(0, 0, sliced.width, sliced.height);
        }
        sCtx.drawImage(
          fullCanvas,
          Math.round(crop.x * scale),
          Math.round(crop.y * scale),
          sliced.width,
          sliced.height,
          0,
          0,
          sliced.width,
          sliced.height,
        );
        targetCanvas = sliced;
      }
    }

    if (options.autoCrop ?? true) {
      targetCanvas = trimCanvasWhitespace(targetCanvas, Math.round(padding * scale), transparent);
    }

    return new Promise<Blob>((resolve, reject) => {
      targetCanvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG image'));
      }, 'image/png');
    });
  }
}
