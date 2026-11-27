import { jsPDF } from 'jspdf';

import {
  DEFAULT_LAYOUT_CONFIG,
  LayoutConfig,
  resolveLayoutConfig,
} from '../../layouts/LayoutConfig';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { ensureMusicFont } from '../../rendering/musicFont';
import logoUrl from '../assets/logo_green.svg';

// Conversion factor: 72 points per inch / 96 pixels per inch
const PX_TO_PT = 72 / 96;

// The wordmark as the website header sets it: Outfit at its heaviest, tightly tracked. The
// bundled copy is registered under its own family name so that it never changes the UI font
// of a host page, and the export does not depend on that page having loaded Outfit itself.
const BRAND_FAMILY = 'ScoreLabs Wordmark';
const BRAND_FONT = `"${BRAND_FAMILY}", "Outfit", "Plus Jakarta Sans", "Roboto", sans-serif`;
const BRAND_INK = '#0f172a';
const BRAND_MUTED = '#64748b';
// The mark fills only the middle of its 1024-square SVG; this is the glyph's own box.
const LOGO_CROP = { x: 220, y: 198, width: 586, height: 628 };

let brandAssets: Promise<HTMLImageElement | null> | null = null;

async function registerBrandFont(weight: 500 | 900): Promise<void> {
  // Lazy for the same reasons as the music font: no font in a graph that never exports, and
  // a bundler that cannot resolve the asset falls back to a system face instead of failing.
  const asset =
    weight === 900
      ? await import('@fontsource/outfit/files/outfit-latin-900-normal.woff2?url')
      : await import('@fontsource/outfit/files/outfit-latin-500-normal.woff2?url');
  const face = new FontFace(BRAND_FAMILY, `url(${asset.default})`, { weight: String(weight) });
  document.fonts.add(await face.load());
}

/**
 * Loads the logo and the wordmark's font once per session. Either may fail (offline, an
 * unusual bundler) — the footer then falls back to a system face, or to the wordmark alone,
 * rather than failing the export.
 */
function loadBrandAssets(): Promise<HTMLImageElement | null> {
  brandAssets ??= (async () => {
    if (document.fonts && typeof FontFace !== 'undefined') {
      await Promise.all([registerBrandFont(500), registerBrandFont(900)]).catch(() => undefined);
    }
    try {
      const img = new Image();
      img.src = logoUrl;
      await img.decode();
      return img;
    } catch {
      return null;
    }
  })();
  return brandAssets;
}

export class ScoreToPDF {
  /**
   * Exports a score to a high-fidelity PDF.
   * @param score The score model
   * @param layout The pre-calculated layout
   * @param layoutConfig The configuration used for the layout
   * @param userTier The user's subscription tier (used for watermarking)
   */
  public static async export(
    score: Score,
    layout: ScoreLayout,
    layoutConfig: LayoutConfig,
    userTier: string = 'free',
  ): Promise<Blob> {
    const EDITOR_PADDING = 48;
    const resolved = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      ...score.layoutConfig,
      ...layoutConfig,
    });
    const config = {
      ...resolved,
      // Printed pages are numbered and footed, whichever view the editor was showing.
      pageless: false,
      stripMode: false,
      marginTop: resolved.marginTop + EDITOR_PADDING,
      marginLeft: resolved.marginLeft + EDITOR_PADDING,
      marginRight: resolved.marginRight + EDITOR_PADDING,
      marginBottom: resolved.marginBottom + EDITOR_PADDING,
    };

    const totalPages = layout.pages.length;
    if (totalPages === 0) throw new Error('No pages to export');

    const firstPage = layout.pages[0];
    const firstPtWidth = (config.pageWidth || firstPage.width) * PX_TO_PT;
    const firstPtHeight = (config.pageHeight || firstPage.height) * PX_TO_PT;

    // Initialize jsPDF with the specific dimensions of the first page
    const doc = new jsPDF({
      orientation: firstPtWidth > firstPtHeight ? 'landscape' : 'portrait',
      unit: 'pt',
      format: [firstPtWidth, firstPtHeight],
      compress: true,
    });

    // High fidelity scale factor (4x the standard 96 DPI screen resolution)
    const scaleFactor = 4;

    for (let i = 0; i < totalPages; i++) {
      const page = layout.pages[i];
      const ptWidth = page.width * PX_TO_PT;
      const ptHeight = page.height * PX_TO_PT;

      if (i > 0) {
        doc.addPage([ptWidth, ptHeight], ptWidth > ptHeight ? 'landscape' : 'portrait');
      }

      // Create a high-resolution offscreen canvas
      const canvas = document.createElement('canvas');
      canvas.width = page.width * scaleFactor;
      canvas.height = page.height * scaleFactor;

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Failed to create canvas context');

      // Apply scaling to the context so all ScoreRenderer commands are upscaled
      ctx.scale(scaleFactor, scaleFactor);

      // Wait for fonts to be ready to ensure text renders correctly. The music font is
      // awaited rather than assumed: an export is a one-shot render with no second paint to
      // fall back on, so a PDF made before it loaded would keep the hand-drawn glyphs for good.
      await ensureMusicFont(config.musicFont);
      const logo = await loadBrandAssets();

      if (document.fonts) {
        await document.fonts.ready;
      }

      // Initialize ScoreRenderer specifically for this context
      // We use 'light' theme for printing to save ink and ensure standard appearance
      const renderer = new ScoreRenderer(ctx, {
        ...config,
        theme: 'light',
        showLayoutBreaks: false,
      });

      // Render the page
      renderer.render(score, layout, i);

      // Add premium branding or watermark based on tier
      // We pass the resolved margins to ensure branding doesn't overlap with music
      if (userTier.toLowerCase() === 'free') {
        this.addWatermark(ctx, page.width, page.height, config, logo);
      } else {
        this.addPremiumBranding(ctx, page.width, page.height, config);
      }

      // Convert to image
      // We use PNG (lossless) for musical scores to avoid JPEG artifacts on lines and text
      const imageData = canvas.toDataURL('image/png');

      // Add to PDF
      doc.addImage(imageData, 'PNG', 0, 0, ptWidth, ptHeight, undefined, 'FAST');
    }

    // Set PDF metadata
    doc.setProperties({
      title: score.title || 'Musical Score',
      subject: 'Generated by ScoreLabs',
      author: score.composer || 'ScoreLabs',
      creator: 'ScoreLabs High Fidelity PDF Engine',
    });

    return doc.output('blob');
  }

  /**
   * Renders multiple score parts individually into one combined PDF document.
   * For each partIndex, only that part is visible in the rendered layout.
   * Pages are ordered: all pages for Part 1, then all pages for Part 2, etc.
   *
   * @param score The score model
   * @param partLayouts Array of { partIndex, layout } pairs in render order
   * @param layoutConfig The layout configuration
   * @param userTier Used for watermarking
   */
  public static async exportParts(
    score: Score,
    partLayouts: { partIndex?: number; layout: ScoreLayout; config?: LayoutConfig }[],
    layoutConfig: LayoutConfig,
    userTier: string = 'free',
  ): Promise<Blob> {
    const validLayouts = partLayouts.filter((p) => p.layout.pages.length > 0);
    if (validLayouts.length === 0) throw new Error('No pages to export');

    const EDITOR_PADDING = 48;
    const resolved = resolveLayoutConfig({
      ...DEFAULT_LAYOUT_CONFIG,
      ...score.layoutConfig,
      ...layoutConfig,
    });
    const config = {
      ...resolved,
      // Printed pages are numbered and footed, whichever view the editor was showing.
      pageless: false,
      stripMode: false,
      marginTop: resolved.marginTop + EDITOR_PADDING,
      marginLeft: resolved.marginLeft + EDITOR_PADDING,
      marginRight: resolved.marginRight + EDITOR_PADDING,
      marginBottom: resolved.marginBottom + EDITOR_PADDING,
    };

    const scaleFactor = 4;

    // Use first valid page for initial doc dimensions
    const firstPage = validLayouts[0].layout.pages[0];
    const firstPtWidth = (config.pageWidth || firstPage.width) * PX_TO_PT;
    const firstPtHeight = (config.pageHeight || firstPage.height) * PX_TO_PT;

    const doc = new jsPDF({
      orientation: firstPtWidth > firstPtHeight ? 'landscape' : 'portrait',
      unit: 'pt',
      format: [firstPtWidth, firstPtHeight],
      compress: true,
    });

    let isFirstPage = true;

    // As above: an export gets one render, so the music font is awaited rather than hoped for.
    await ensureMusicFont(config.musicFont);
    const logo = await loadBrandAssets();

    if (document.fonts) {
      await document.fonts.ready;
    }

    for (const { partIndex, layout, config: partConfig } of validLayouts) {
      // Each part may be engraved at its own size and on its own paper — that is the
      // whole point of extracting parts from a score that had to shrink to fit.
      const pageConfig = partConfig
        ? {
            ...resolveLayoutConfig({ ...DEFAULT_LAYOUT_CONFIG, ...partConfig }),
            marginTop: (partConfig.marginTop ?? resolved.marginTop) + EDITOR_PADDING,
            marginLeft: (partConfig.marginLeft ?? resolved.marginLeft) + EDITOR_PADDING,
            marginRight: (partConfig.marginRight ?? resolved.marginRight) + EDITOR_PADDING,
            marginBottom: (partConfig.marginBottom ?? resolved.marginBottom) + EDITOR_PADDING,
          }
        : config;

      for (let i = 0; i < layout.pages.length; i++) {
        const page = layout.pages[i];
        const ptWidth = page.width * PX_TO_PT;
        const ptHeight = page.height * PX_TO_PT;

        if (!isFirstPage) {
          doc.addPage([ptWidth, ptHeight], ptWidth > ptHeight ? 'landscape' : 'portrait');
        }
        isFirstPage = false;

        const canvas = document.createElement('canvas');
        canvas.width = page.width * scaleFactor;
        canvas.height = page.height * scaleFactor;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('Failed to create canvas context');

        ctx.scale(scaleFactor, scaleFactor);

        const renderer = new ScoreRenderer(ctx, {
          ...pageConfig,
          theme: 'light',
          showLayoutBreaks: false,
        });

        renderer.render(score, layout, i);

        if (userTier.toLowerCase() === 'free') {
          this.addWatermark(ctx, page.width, page.height, pageConfig, logo);
        } else {
          this.addPremiumBranding(ctx, page.width, page.height, pageConfig);
        }

        const imageData = canvas.toDataURL('image/png');
        doc.addImage(imageData, 'PNG', 0, 0, ptWidth, ptHeight, undefined, 'FAST');

        // Add a subtle part label in the top margin on the first page only if the page did not already render partHeaderName
        if (i === 0 && partIndex !== undefined && partIndex >= 0 && !page.partHeaderName) {
          const part = score.parts[partIndex];

          if (part) {
            doc.setFontSize(8);
            doc.setTextColor(150, 150, 150);
            const labelX = pageConfig.marginLeft * PX_TO_PT;
            const labelY = Math.max((pageConfig.marginTop / 2) * PX_TO_PT, 8);
            doc.text(`Part: ${part.name}`, labelX, labelY);
          }
        }
      }
    }

    doc.setProperties({
      title: `${score.title || 'Musical Score'} — Individual Parts`,
      subject: 'Generated by ScoreLabs',
      author: score.composer || 'ScoreLabs',
      creator: 'ScoreLabs High Fidelity PDF Engine',
    });

    return doc.output('blob');
  }

  /**
   * Free-tier marks: a faint diagonal watermark across the page, and the ScoreLabs logo and
   * wordmark in the bottom-right corner, sitting in the bottom margin below the music.
   */
  private static addWatermark(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: LayoutConfig,
    logo: HTMLImageElement | null,
  ): void {
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = BRAND_INK;
    ctx.font = `900 80px ${BRAND_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillText('ScoreLabs Free', 0, 0);
    ctx.restore();

    this.drawBrandFooter(ctx, width, height, config, logo);
  }

  /**
   * The logo and "ScoreLabs" wordmark, right-aligned to the music's right edge and centred
   * in the bottom margin, with the site's address set small beneath the wordmark.
   */
  private static drawBrandFooter(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: LayoutConfig,
    logo: HTMLImageElement | null,
  ): void {
    const wordmarkSize = 15;
    const captionSize = 7.5;
    const logoHeight = 22;
    const logoWidth = (logoHeight * LOGO_CROP.width) / LOGO_CROP.height;
    const gap = 6;

    const right = width - config.marginRight;
    const centreY = height - Math.max(24, config.marginBottom / 2);

    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    // Canvas letter-spacing is recent; where it is missing the wordmark just sets a touch wider.
    const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string };

    ctx.font = `900 ${wordmarkSize}px ${BRAND_FONT}`;
    spaced.letterSpacing = '-0.5px';
    const wordmarkWidth = ctx.measureText('ScoreLabs').width;
    const wordmarkBaseline = centreY + 1;
    ctx.fillStyle = BRAND_INK;
    ctx.fillText('ScoreLabs', right, wordmarkBaseline);

    ctx.font = `500 ${captionSize}px ${BRAND_FONT}`;
    spaced.letterSpacing = '0.4px';
    ctx.fillStyle = BRAND_MUTED;
    ctx.fillText('scorelabs.app', right, wordmarkBaseline + captionSize + 2);

    if (logo) {
      const logoX = right - wordmarkWidth - gap - logoWidth;
      const logoY = centreY - logoHeight / 2 + 1;
      ctx.drawImage(
        logo,
        LOGO_CROP.x,
        LOGO_CROP.y,
        LOGO_CROP.width,
        LOGO_CROP.height,
        logoX,
        logoY,
        logoWidth,
        logoHeight,
      );
    }
    ctx.restore();
  }

  /**
   * Adds subtle premium branding for paid users.
   */
  private static addPremiumBranding(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: LayoutConfig,
  ): void {
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 10px "Georgia", serif';
    ctx.textAlign = 'right';
    // Position branding within the margins
    const x = width - config.marginRight;
    const y = height - config.marginBottom / 2;
    ctx.fillText('ScoreLabs.app', x, y);
    ctx.restore();
  }
}
