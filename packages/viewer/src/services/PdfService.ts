import { calculateScoreLayout } from '../../layouts';
import { LayoutConfig } from '../../layouts/LayoutConfig';
import { resolveViewLayoutConfig } from '../../layouts/ViewLayout';
import { Score } from '../../models/Score';
import { ScoreToPDF } from '../exporters/ScoreToPDF';
import { isNativeMobileViewer, triggerViewerBlobDownload } from '../utils/fileDownload';

export interface PdfExportItem {
  viewId: string;
  copies: number;
}

export interface PdfExportOptions {
  items: PdfExportItem[];
  outputMode: 'combined' | 'separate';
  groupMultiMeasureRests?: boolean;
  optimizePageTurns?: boolean;
}

export class PdfService {
  static async download(
    score: Score,
    layoutConfig: LayoutConfig,
    instrumentSettings: { partIndex: number; visible: boolean; volume: number }[],
    userTier: 'free' | 'premium',
  ): Promise<void> {
    const visiblePartIndices = instrumentSettings.filter((s) => s.visible).map((s) => s.partIndex);

    const EDITOR_PADDING = 48;
    const pdfConfig: LayoutConfig = {
      ...layoutConfig,
      // Paper has pages, whatever the screen is showing: Scroll and Strip view lay the score
      // out without them, and that must never reach a printout.
      pageless: false,
      stripMode: false,
      marginTop: (layoutConfig.marginTop || 0) + EDITOR_PADDING,
      marginLeft: (layoutConfig.marginLeft || 0) + EDITOR_PADDING,
      marginRight: (layoutConfig.marginRight || 0) + EDITOR_PADDING,
      marginBottom: (layoutConfig.marginBottom || 0) + EDITOR_PADDING,
    };

    const layout = calculateScoreLayout(score, pdfConfig, visiblePartIndices);
    const pdfBlob = await ScoreToPDF.export(score, layout, layoutConfig, userTier);

    await triggerViewerBlobDownload(pdfBlob, `${score.title || 'score'}.pdf`);
  }

  static async print(
    score: Score,
    layoutConfig: LayoutConfig,
    instrumentSettings: { partIndex: number; visible: boolean; volume: number }[],
    userTier: 'free' | 'premium',
  ): Promise<void> {
    const visiblePartIndices = instrumentSettings.filter((s) => s.visible).map((s) => s.partIndex);

    const EDITOR_PADDING = 48;
    const pdfConfig: LayoutConfig = {
      ...layoutConfig,
      pageless: false,
      stripMode: false,
      marginTop: (layoutConfig.marginTop || 0) + EDITOR_PADDING,
      marginLeft: (layoutConfig.marginLeft || 0) + EDITOR_PADDING,
      marginRight: (layoutConfig.marginRight || 0) + EDITOR_PADDING,
      marginBottom: (layoutConfig.marginBottom || 0) + EDITOR_PADDING,
    };

    const layout = calculateScoreLayout(score, pdfConfig, visiblePartIndices);
    const pdfBlob = await ScoreToPDF.export(score, layout, layoutConfig, userTier);

    if (isNativeMobileViewer()) {
      await triggerViewerBlobDownload(pdfBlob, `${score.title || 'score'}.pdf`);
      return;
    }

    const url = URL.createObjectURL(pdfBlob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error('Direct print failed, opening in new window:', err);
        window.open(url, '_blank');
      }
      setTimeout(() => {
        if (iframe.parentNode) {
          document.body.removeChild(iframe);
        }
        URL.revokeObjectURL(url);
      }, 60000);
    };
  }

  /**
   * Exports each instrument (part) as its own section and combines them into
   * a single PDF file. Pages are ordered: all pages for Part 1, then Part 2, etc.
   */
  static async downloadIndividualParts(
    score: Score,
    layoutConfig: LayoutConfig,
    userTier: 'free' | 'premium',
  ): Promise<void> {
    if (score.parts.length === 0) throw new Error('No parts to export');

    const EDITOR_PADDING = 48;

    // Build a layout for each part, keeping only that part visible — and at that part's
    // own view size, not the full score's. A part extracted from a 20-stave score is
    // useless engraved at the size the conductor needed to fit them all on a page.
    const partLayouts: {
      partIndex: number;
      layout: ReturnType<typeof calculateScoreLayout>;
      config: LayoutConfig;
    }[] = [];

    for (let i = 0; i < score.parts.length; i++) {
      const viewConfig = resolveViewLayoutConfig(score, layoutConfig, score.parts[i].id);
      const partConfig: LayoutConfig = {
        ...viewConfig,
        pageless: false,
        stripMode: false,
        marginTop: (viewConfig.marginTop || 0) + EDITOR_PADDING,
        marginLeft: (viewConfig.marginLeft || 0) + EDITOR_PADDING,
        marginRight: (viewConfig.marginRight || 0) + EDITOR_PADDING,
        marginBottom: (viewConfig.marginBottom || 0) + EDITOR_PADDING,
      };
      const layout = calculateScoreLayout(score, partConfig, [i]);

      if (layout.pages.length > 0) {
        partLayouts.push({ partIndex: i, layout, config: viewConfig });
      }
    }

    if (partLayouts.length === 0) throw new Error('No pages produced for individual parts');

    // Render all parts into one combined PDF
    const combinedBlob = await ScoreToPDF.exportParts(score, partLayouts, layoutConfig, userTier);

    await triggerViewerBlobDownload(combinedBlob, `${score.title || 'score'}-parts.pdf`);
  }

  /**
   * Exports a customized selection of score views and instrument parts with copy counts,
   * either combined into one print-ready PDF booklet or downloaded as separate PDF files.
   */
  static async exportSelection(
    score: Score,
    layoutConfig: LayoutConfig,
    userTier: 'free' | 'premium',
    options: PdfExportOptions,
  ): Promise<void> {
    const activeItems = options.items.filter((item) => item.copies > 0);
    if (activeItems.length === 0) throw new Error('No views or parts selected for export');

    const EDITOR_PADDING = 48;
    const sections: {
      partIndex?: number;
      label: string;
      copies: number;
      layout: ReturnType<typeof calculateScoreLayout>;
      config: LayoutConfig;
    }[] = [];

    for (const item of activeItems) {
      const view = score.getView(item.viewId);
      const partIndices = score.partIndicesForView(item.viewId);
      let viewConfig = resolveViewLayoutConfig(score, layoutConfig, item.viewId);

      if (view?.kind === 'part') {
        if (options.groupMultiMeasureRests !== undefined) {
          viewConfig = { ...viewConfig, groupMultiMeasureRests: options.groupMultiMeasureRests };
        }
        if (options.optimizePageTurns !== undefined) {
          viewConfig = { ...viewConfig, optimizePageTurns: options.optimizePageTurns };
        }
      }

      const paddedConfig: LayoutConfig = {
        ...viewConfig,
        pageless: false,
        stripMode: false,
        marginTop: (viewConfig.marginTop || 0) + EDITOR_PADDING,
        marginLeft: (viewConfig.marginLeft || 0) + EDITOR_PADDING,
        marginRight: (viewConfig.marginRight || 0) + EDITOR_PADDING,
        marginBottom: (viewConfig.marginBottom || 0) + EDITOR_PADDING,
      };

      const layout = calculateScoreLayout(score, paddedConfig, partIndices);

      if (layout.pages.length > 0) {
        const singlePartIdx = partIndices.length === 1 ? partIndices[0] : undefined;
        sections.push({
          partIndex: singlePartIdx,
          label: view?.name || 'Score',
          copies: Math.max(1, Math.min(50, Math.round(item.copies))),
          layout,
          config: viewConfig,
        });
      }
    }

    if (sections.length === 0) throw new Error('No pages produced for selected views');

    const baseTitle = score.title || 'score';

    if (options.outputMode === 'separate' && sections.length > 1) {
      for (const section of sections) {
        const repeated = Array.from({ length: section.copies }, () => ({
          partIndex: section.partIndex,
          layout: section.layout,
          config: section.config,
        }));
        const blob = await ScoreToPDF.exportParts(score, repeated, layoutConfig, userTier);
        const safeLabel = section.label.replace(/[/\\?%*:|"<>]/g, '-');
        await triggerViewerBlobDownload(blob, `${baseTitle} - ${safeLabel}.pdf`);
      }
      return;
    }

    const combinedLayouts: {
      partIndex?: number;
      layout: ReturnType<typeof calculateScoreLayout>;
      config: LayoutConfig;
    }[] = [];

    for (const section of sections) {
      for (let c = 0; c < section.copies; c++) {
        combinedLayouts.push({
          partIndex: section.partIndex,
          layout: section.layout,
          config: section.config,
        });
      }
    }

    const blob = await ScoreToPDF.exportParts(score, combinedLayouts, layoutConfig, userTier);
    const onlyParts = activeItems.every((i) => i.viewId !== 'score');
    const filename =
      sections.length === 1 && sections[0].partIndex !== undefined
        ? `${baseTitle} - ${sections[0].label.replace(/[/\\?%*:|"<>]/g, '-')}.pdf`
        : onlyParts
          ? `${baseTitle}-parts.pdf`
          : `${baseTitle}.pdf`;
    await triggerViewerBlobDownload(blob, filename);
  }
}
