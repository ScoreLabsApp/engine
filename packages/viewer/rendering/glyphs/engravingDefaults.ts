/**
 * Bravura's own engraving defaults, in staff spaces.
 *
 * GENERATED — do not edit. Run `npx tsx scripts/generate-engraving-defaults.ts` after
 * changing the vendored metadata, and see `vendor/README.md` for why this file exists
 * separately from it.
 *
 * These are the weights of the things that are *not* glyphs: a beam, a stem, a staff line, a
 * barline are rectangles the renderer draws, so no amount of measuring the font reaches them.
 * The font declares what they should be, which is the alternative to tuning them by eye.
 *
 * Every value is a multiple of one staff space, so a renderer multiplies by `staffLineSpacing`
 * — the same unit `LayoutConfig`'s own multipliers use.
 */
export const BRAVURA_FONT_VERSION = 1.38;

export interface EngravingDefaults {
  arrowShaftThickness: number;
  barlineSeparation: number;
  beamSpacing: number;
  beamThickness: number;
  bracketThickness: number;
  dashedBarlineDashLength: number;
  dashedBarlineGapLength: number;
  dashedBarlineThickness: number;
  hairpinThickness: number;
  legerLineExtension: number;
  legerLineThickness: number;
  lyricLineThickness: number;
  octaveLineThickness: number;
  pedalLineThickness: number;
  repeatBarlineDotSeparation: number;
  repeatEndingLineThickness: number;
  slurEndpointThickness: number;
  slurMidpointThickness: number;
  staffLineThickness: number;
  stemThickness: number;
  subBracketThickness: number;
  textEnclosureThickness: number;
  thickBarlineThickness: number;
  thinBarlineThickness: number;
  tieEndpointThickness: number;
  tieMidpointThickness: number;
  tupletBracketThickness: number;
}

export const ENGRAVING_DEFAULTS: EngravingDefaults = {
  arrowShaftThickness: 0.16,
  barlineSeparation: 0.4,
  beamSpacing: 0.25,
  beamThickness: 0.5,
  bracketThickness: 0.5,
  dashedBarlineDashLength: 0.5,
  dashedBarlineGapLength: 0.25,
  dashedBarlineThickness: 0.16,
  hairpinThickness: 0.16,
  legerLineExtension: 0.4,
  legerLineThickness: 0.16,
  lyricLineThickness: 0.16,
  octaveLineThickness: 0.16,
  pedalLineThickness: 0.16,
  repeatBarlineDotSeparation: 0.16,
  repeatEndingLineThickness: 0.16,
  slurEndpointThickness: 0.1,
  slurMidpointThickness: 0.22,
  staffLineThickness: 0.13,
  stemThickness: 0.12,
  subBracketThickness: 0.16,
  textEnclosureThickness: 0.16,
  thickBarlineThickness: 0.5,
  thinBarlineThickness: 0.16,
  tieEndpointThickness: 0.1,
  tieMidpointThickness: 0.22,
  tupletBracketThickness: 0.16,
};
