import { Box } from '@mui/material';

/**
 * Time-signature glyphs for the interface, drawn from the same path data the
 * score uses in `rendering/glyphs/SignatureGlyphs.ts`.
 *
 * Each viewBox is centred on that glyph's own C, so the two line up with each
 * other and with the staff — the C spans the second line to the fourth, and the
 * cut stroke extends past it.
 *
 * Deliberately not the Unicode characters 𝄴 and 𝄵: they live in the Musical
 * Symbols block, which most system fonts have no glyph for, so they render as a
 * blank or a tofu box.
 */

const COMMON_TIME_PATH =
  'M5.65,-0.4L5.7,2.85Q5.75,4.7 6.45,6.3Q7.25,8.6 10.65,9.05Q13.7,9.05 15.35,7Q17.05,4.85 17.4,2.35L18.55,2.35Q18.25,5.9 16,8.15Q13.7,10.4 9.8,10.45Q7.65,10.4 5.6,9.4Q3.55,8.35 2.3,6.8Q-0.15,3.75 0,-0.1Q0,-4.35 3.55,-7.35Q4.85,-8.5 6.65,-9.25L10.3,-10Q13,-10 15.45,-8.65Q17.9,-7.3 18.4,-4.7Q18.65,-3.3 17.75,-1.9Q16.85,-0.5 14.8,-0.4Q13.4,-0.4 12.3,-1.15Q11.25,-1.9 11.15,-3.3Q11.45,-5.65 14,-6.4Q14.75,-6.45 15.2,-6.85Q15.2,-7.35 14.8,-7.65Q13.55,-8.55 11.95,-8.65Q10.25,-8.75 9,-8.15Q7.75,-7.55 7.1,-6.75Q5.35,-3.95 5.65,-0.4';

const CUT_TIME_PATH =
  'M9.65,-17L9.65,-10.2Q12.8,-10.2 15.35,-8.85Q17.95,-7.5 18.4,-4.9Q18.65,-3.55 17.75,-2.15Q16.85,-0.75 14.8,-0.65Q13.4,-0.65 12.3,-1.4Q11.25,-2.15 11.15,-3.55Q11.45,-5.85 14,-6.65Q14.75,-6.65 15.2,-7.05Q15.25,-7.85 13.95,-8.3L11.95,-8.85L9.65,-8.6L9.65,8.6Q12.2,9.5 14.4,7.55Q16.6,5.6 17.4,2.1L18.55,2.1Q18.25,5.6 15.95,7.9Q13.65,10.15 9.65,10.25L9.65,17.05L8.25,17.05L8.25,10.05Q4.15,9.25 2.05,6.25Q0,3.3 0,-0.35Q0.1,-3.85 2.35,-6.45Q4.6,-9.1 8.25,-9.9L8.25,-17L9.65,-17M5.65,-2.5L5.65,2.8Q5.65,4 6.15,5.6Q6.7,7.15 8.25,8.15L8.25,-8Q5.65,-6.4 5.65,-2.5';

/** The engraved numeral 4, spanning x 0–13.2 and y −8–8.8 in glyph units. */
const FOUR_PATH =
  'M6.35,-2.3Q3.7,0.95 1.55,2.75L1.55,2.85L6.9,2.85L6.9,-0.6L11.25,-4.7L11.25,2.85L13.2,2.85L13.2,4.25L11.25,4.25L11.25,5Q11.2,6.2 11.55,6.85Q11.9,7.5 13.15,7.55L13.15,8.8L4.9,8.8L4.9,7.55Q6.2,7.5 6.55,6.85Q6.9,6.2 6.9,5L6.9,4.25L0,4.25L0,2.85Q2.2,0.75 3.2,-2.15Q4.3,-5.1 4.6,-8L10.45,-8Q9.05,-5.55 6.35,-2.3';

interface MeterGlyphProps {
  /** Rendered height in px; the width follows the glyph's own proportions. */
  size?: number;
  title?: string;
}

export function CommonTimeGlyph({ size = 22, title }: MeterGlyphProps) {
  return (
    <Box
      component="svg"
      viewBox="-1 -10.445 21 20.9"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      sx={{ height: size, width: size * 1.0, display: 'block' }}
    >
      {title && <title>{title}</title>}
      <path d={COMMON_TIME_PATH} fill="currentColor" />
    </Box>
  );
}

export function CutTimeGlyph({ size = 22, title }: MeterGlyphProps) {
  return (
    <Box
      component="svg"
      viewBox="-1 -17.025 21 34.05"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      sx={{ height: size, width: size * 0.6, display: 'block' }}
    >
      {title && <title>{title}</title>}
      <path d={CUT_TIME_PATH} fill="currentColor" />
    </Box>
  );
}

/**
 * A stacked 4/4, for the dialog's own icon. The two numerals sit 10 glyph units
 * apart, which is what puts them either side of the middle line on a staff.
 */
export function FourFourGlyph({ size = 22, title }: MeterGlyphProps) {
  return (
    <Box
      component="svg"
      viewBox="-1 -24 15 34"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      sx={{ height: size, width: size * 0.45, display: 'block' }}
    >
      {title && <title>{title}</title>}
      <path d={FOUR_PATH} fill="currentColor" transform="translate(0,-10)" />
      <path d={FOUR_PATH} fill="currentColor" />
    </Box>
  );
}
