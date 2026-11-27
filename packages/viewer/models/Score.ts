import {
  LayoutConfig,
  MusicXMLImportOptions,
  PAPER_DIMENSIONS,
  ScoreJSON,
  Score as SharedScore,
} from '@scorelabs/core';

import { MusicXMLParser } from '../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../layouts/LayoutConfig';
import { fitNoteSize, overflowsPage } from '../layouts/NoteSizeFit';
import { calculateScoreLayout } from '../layouts/ScoreLayout';

export class Score extends SharedScore {
  static autoCoverPageThreshold = 8;

  /**
   * Shrinks the note size until the score fits its pages, and moves to bigger paper when
   * even the smallest legible size is not enough.
   *
   * Only ever shrinks: this runs at import, where the incoming size is the publisher's
   * intent and growing past it would be second-guessing them. Per-view auto sizing (see
   * `resolveViewLayoutConfig`) is the one that also grows, because a single part extracted
   * from a 20-stave score genuinely needs to.
   */
  static autoFitNoteSize(
    score: SharedScore,
    baseConfig: LayoutConfig = DEFAULT_LAYOUT_CONFIG,
  ): SharedScore {
    const currentSls = score.layoutConfig?.staffLineSpacing ?? baseConfig.staffLineSpacing ?? 9;
    const currentPaperSize = score.layoutConfig?.paperSize ?? baseConfig.paperSize ?? 'A4';
    const isLandscape = (score.layoutConfig?.orientation ?? baseConfig.orientation) === 'landscape';

    const testConfig: LayoutConfig = {
      ...baseConfig,
      ...score.layoutConfig,
      staffLineSpacing: currentSls,
      pageless: false,
    };

    if (!overflowsPage(score, testConfig)) {
      return score;
    }

    const fittedSls = fitNoteSize(score, testConfig, { max: currentSls });

    // Below ~3px a staff stops being readable at all, so grow the paper instead and fit
    // again there — the note size the reader gets matters more than the sheet size.
    if (fittedSls <= 3.0 && currentPaperSize !== 'A3') {
      const a3Dims = PAPER_DIMENSIONS.A3;
      const a3Config: LayoutConfig = {
        ...testConfig,
        paperSize: 'A3',
        pageWidth: isLandscape ? a3Dims.height : a3Dims.width,
        pageHeight: isLandscape ? a3Dims.width : a3Dims.height,
        staffLineSpacing: currentSls,
      };
      // Still capped by the size the score arrived at: the bigger sheet is there to rescue a
      // staff that had become illegible, not to reprint the publisher's rastral larger.
      const a3Sls = fitNoteSize(score, a3Config, { max: currentSls });

      return score.withLayoutConfig({
        paperSize: 'A3',
        pageWidth: a3Config.pageWidth,
        pageHeight: a3Config.pageHeight,
        staffLineSpacing: a3Sls,
        // Remembered so a single-part view can go back to the paper the score arrived on.
        autoPaperEscalatedFrom: currentPaperSize,
      });
    }

    return score.withLayoutConfig({ staffLineSpacing: fittedSls });
  }

  static checkAutoCoverPage(score: SharedScore): SharedScore {
    if (!score.hasCoverPage) {
      const currentConfig = {
        ...DEFAULT_LAYOUT_CONFIG,
        ...score.layoutConfig,
      };
      const layout = calculateScoreLayout(score as unknown as SharedScore, currentConfig);

      if (layout.pages.length > Score.autoCoverPageThreshold) {
        return score.withHasCoverPage(true);
      }
    }

    return score;
  }

  static async fromMusicXML(xmlString: string, options?: MusicXMLImportOptions): Promise<Score> {
    const parser = new MusicXMLParser();
    const json = parser.parse(xmlString, options);
    let score = (Score.fromJSON(json) as Score).withAutoBeam() as Score;
    score = Score.autoFitNoteSize(score) as Score;

    return Score.checkAutoCoverPage(score) as Score;
  }

  static async fromMusicXMLBinary(
    data: ArrayBuffer,
    options?: MusicXMLImportOptions,
  ): Promise<Score> {
    const parser = new MusicXMLParser();
    const json = await parser.parseBinary(data, options);
    let score = (Score.fromJSON(json) as Score).withAutoBeam() as Score;
    score = Score.autoFitNoteSize(score) as Score;

    return Score.checkAutoCoverPage(score) as Score;
  }
}
export type { ScoreJSON };
export type { ScoreView, ScoreViewsJSON, ViewLayoutOverride, ViewNoteSize } from '@scorelabs/core';
