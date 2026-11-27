import { Box, SvgIcon, SvgIconProps } from '@mui/material';
/* eslint-disable react-refresh/only-export-components */
import React from 'react';

import { Duration } from '../../../models/types';
import { MUSIC_FONT_FAMILY } from '../../../rendering/glyphs/smufl';
import { useMusicFont } from '../../hooks/useMusicFont';

export const LucideIcon = ({
  icon: Icon,
  ...props
}: { icon: React.ElementType } & SvgIconProps) => (
  <SvgIcon {...props}>
    <Icon size={20} strokeWidth={1.5} />
  </SvgIcon>
);

export const HeroIcon = ({ icon: Icon, ...props }: { icon: React.ElementType } & SvgIconProps) => (
  <SvgIcon {...props}>
    <Icon />
  </SvgIcon>
);

export const ViolinIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      fill="currentColor"
      d="M12,2C10.9,2 10,2.9 10,4V6.1C8.2,6.6 7,8.3 7,10.2V11A1,1 0 0,0 8,12A1,1 0 0,0 9,11V10.2C9,9.1 9.9,8.2 11,8.2V15.9L10.5,16A2.5,2.5 0 0,0 8,18.5A2.5,2.5 0 0,0 10.5,21A2.5,2.5 0 0,0 13,18.5A2.5,2.5 0 0,0 11.5,16.2V8.2C12.1,8.2 13,9.1 13,10.2V11A1,1 0 0,0 14,12A1,1 0 0,0 15,11V10.2C15,8.3 13.8,6.6 12,6.1V4C12,2.9 11.1,2 10,2H12Z"
    />
  </SvgIcon>
);

export const SwingIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <circle cx="7" cy="18" r="3" />
    <path d="M10 18 L10 6" stroke="currentColor" strokeWidth="2" />
    <circle cx="17" cy="16" r="3" />
    <path d="M20 16 L20 4" stroke="currentColor" strokeWidth="2" />
    <path d="M10 6 L20 4 L20 7 L10 9 Z" />
  </SvgIcon>
);

export const PedalIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Base plate */}
    <rect x="2" y="19" width="20" height="2.5" rx="1.2" fill="currentColor" opacity="0.4" />
    {/* Left pedal */}
    <path
      d="M4.5 9.5 C4.5 8.7 5.2 8 6 8 L9 8 C9.8 8 10.5 8.7 10.5 9.5 L10.5 17.5 C10.5 18.3 9.8 19 9 19 L6 19 C5.2 19 4.5 18.3 4.5 17.5 Z"
      fill="currentColor"
    />
    <line
      x1="7.5"
      y1="10.5"
      x2="7.5"
      y2="16.5"
      stroke="white"
      strokeWidth="1.2"
      strokeLinecap="round"
      opacity="0.6"
    />
    {/* Right pedal */}
    <path
      d="M13.5 9.5 C13.5 8.7 14.2 8 15 8 L18 8 C18.8 8 19.5 8.7 19.5 9.5 L19.5 17.5 C19.5 18.3 18.8 19 18 19 L15 19 C14.2 19 13.5 18.3 13.5 17.5 Z"
      fill="currentColor"
    />
    <line
      x1="16.5"
      y1="10.5"
      x2="16.5"
      y2="16.5"
      stroke="white"
      strokeWidth="1.2"
      strokeLinecap="round"
      opacity="0.6"
    />
    {/* Wireless / Bluetooth wave indicator on top */}
    <path
      d="M9 4.5 C10.8 3.2 13.2 3.2 15 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      opacity="0.8"
    />
    <path
      d="M10.5 6.2 C11.4 5.5 12.6 5.5 13.5 6.2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      opacity="0.8"
    />
  </SvgIcon>
);

export const StaffLinesIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {[3, 7, 11, 15, 19].map((y) => (
      <line key={y} x1="2" y1={y} x2="22" y2={y} stroke="currentColor" strokeWidth="1.6" />
    ))}
  </SvgIcon>
);

export const CrossStaffUpIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Upper staff pair */}
    <line x1="2" y1="4" x2="22" y2="4" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    <line x1="2" y1="7" x2="22" y2="7" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    {/* Lower staff pair */}
    <line x1="2" y1="17" x2="22" y2="17" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    <line x1="2" y1="20" x2="22" y2="20" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    {/* Lower notehead */}
    <ellipse
      cx="6.5"
      cy="18.5"
      rx="2.4"
      ry="1.7"
      transform="rotate(-15 6.5 18.5)"
      fill="currentColor"
    />
    {/* Lower note stem going up to meet beam */}
    <line x1="8.3" y1="18" x2="8.3" y2="5" stroke="currentColor" strokeWidth="1.5" />
    {/* Upper notehead */}
    <ellipse
      cx="17.5"
      cy="5.5"
      rx="2.4"
      ry="1.7"
      transform="rotate(-15 17.5 5.5)"
      fill="currentColor"
    />
    {/* Upper note stem */}
    <line x1="19.3" y1="5.5" x2="19.3" y2="3" stroke="currentColor" strokeWidth="1.5" />
    {/* Beam connecting them across */}
    <polygon points="8.3,5 19.3,3 19.3,5.2 8.3,7.2" fill="currentColor" />
    {/* Upward motion cue */}
    <path
      d="M13 14.5l0 -5m-2 2l2 -2l2 2"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export const CrossStaffDownIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Upper staff pair */}
    <line x1="2" y1="4" x2="22" y2="4" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    <line x1="2" y1="7" x2="22" y2="7" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    {/* Lower staff pair */}
    <line x1="2" y1="17" x2="22" y2="17" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    <line x1="2" y1="20" x2="22" y2="20" stroke="currentColor" strokeWidth="1" opacity="0.45" />
    {/* Upper notehead */}
    <ellipse
      cx="6.5"
      cy="5.5"
      rx="2.4"
      ry="1.7"
      transform="rotate(-15 6.5 5.5)"
      fill="currentColor"
    />
    {/* Upper note stem going down */}
    <line x1="8.3" y1="5.5" x2="8.3" y2="19" stroke="currentColor" strokeWidth="1.5" />
    {/* Lower notehead */}
    <ellipse
      cx="17.5"
      cy="18.5"
      rx="2.4"
      ry="1.7"
      transform="rotate(-15 17.5 18.5)"
      fill="currentColor"
    />
    {/* Lower note stem */}
    <line x1="19.3" y1="18.5" x2="19.3" y2="21" stroke="currentColor" strokeWidth="1.5" />
    {/* Beam connecting them across */}
    <polygon points="8.3,17 19.3,19 19.3,21.2 8.3,19.2" fill="currentColor" />
    {/* Downward motion cue */}
    <path
      d="M13 9.5l0 5m-2 -2l2 2l2 -2"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export const CrossStaffResetIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Staff lines */}
    <line x1="2" y1="7" x2="22" y2="7" stroke="currentColor" strokeWidth="1" opacity="0.4" />
    <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="1" opacity="0.4" />
    <line x1="2" y1="17" x2="22" y2="17" stroke="currentColor" strokeWidth="1" opacity="0.4" />
    {/* Notehead seated on middle line */}
    <ellipse cx="9" cy="12" rx="2.6" ry="1.8" transform="rotate(-15 9 12)" fill="currentColor" />
    <line x1="11" y1="11.5" x2="11" y2="4" stroke="currentColor" strokeWidth="1.5" />
    {/* Return / Reset curved arrow */}
    <path
      d="M19 11a4 4 0 0 0-4-4h-2m2-2.5L12.5 7 15 9.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export const MeasureBeforeIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Plus on the left */}
    <path d="M3 12h6m-3-3v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    {/* Measure on the right */}
    <path d="M13 6v12m8-12v12" stroke="currentColor" strokeWidth="1.5" />
    <path d="M13 8h8m-8 4h8m-8 4h8" stroke="currentColor" strokeWidth="1" opacity="0.5" />
  </SvgIcon>
);

export const MeasureAfterIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Measure on the left */}
    <path d="M3 6v12m8-12v12" stroke="currentColor" strokeWidth="1.5" />
    <path d="M3 8h8m-8 4h8m-8 4h8" stroke="currentColor" strokeWidth="1" opacity="0.5" />
    {/* Plus on the right */}
    <path d="M15 12h6m-3-3v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </SvgIcon>
);

export const CrescendoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M2 8 L14 12 L2 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export const DynamicsIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <text
      x="2"
      y="17"
      fontFamily="serif"
      fontStyle="italic"
      fontSize="13"
      fontWeight="bold"
      fill="currentColor"
    >
      mf
    </text>
  </SvgIcon>
);

export const NoteNavIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <ellipse cx="8" cy="18" rx="5" ry="3.5" transform="rotate(-15 8 18)" fill="currentColor" />
    <line x1="12.8" y1="17" x2="12.8" y2="4" stroke="currentColor" strokeWidth="2" />
  </SvgIcon>
);

export const TrillIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <text
      x="4"
      y="16"
      fontFamily="serif"
      fontStyle="italic"
      fontSize="14"
      fontWeight="bold"
      fill="currentColor"
    >
      tr
    </text>
  </SvgIcon>
);

/** The zigzag with a vertical stroke: a mordent drops to the note below (Gould p. 123). */
export const MordentIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M12.8,7.1L8,12.5Q7.45,13.15 6.7,12.65L2.1,8.85Q1.5,8.15 0.8,8.7L0.5,9L0.5,16.4L-0.85,16.4L-0.85,10.4L-2.8,12.5Q-3.35,13.15 -4.05,12.65L-8.7,8.85Q-9.3,8.15 -9.95,8.7L-13,11.9L-13,9.55L-7.25,3.4Q-6.55,2.9 -5.95,3.55L-0.85,7.75L-0.85,0.25L0.5,0.25L0.5,6.7L3.55,3.4Q4.2,2.9 4.8,3.55L9.5,7.3Q10.25,7.85 10.75,7.2L12.8,4.95L12.8,7.1"
      transform="translate(15, 6) scale(0.85)"
    />
  </SvgIcon>
);

/** The plain zigzag: an inverted (upper) mordent rises to the note above. */
export const InvertedMordentIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M4.85,-1.774L9.45,2.045Q10.05,2.698 10.75,2.196L13.8,-1.021L13.8,1.291L8.05,7.523Q7.45,8.176 6.75,7.673L2.15,3.854Q1.55,3.201 0.85,3.703L-2.75,7.523Q-3.35,8.176 -4,7.673L-8.65,3.854Q-9.25,3.151 -9.95,3.703L-13,6.92L-13,4.558L-7.25,-1.573Q-6.65,-2.277 -5.95,-1.774L-1.3,2.045Q-0.75,2.698 -0.05,2.196L3.55,-1.573Q4.15,-2.277 4.85,-1.774"
      transform="translate(15, 10) scale(0.85)"
    />
  </SvgIcon>
);

export const TurnIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M14.3,5.4Q14.35,7.6 12.55,9.05Q10.75,10.55 8.35,10.6Q4.05,10.35 0.75,7.7L-4.15,4.4Q-6.05,2.95 -8.3,2.8Q-9.95,3.05 -10.65,3.95Q-11.35,4.85 -11.3,5.85Q-11.3,6.8 -10.75,7.45Q-10.2,8.15 -9.1,8.15Q-8.35,8.05 -7.75,7.55Q-7.15,7.05 -6.05,7Q-4.6,7 -4.05,8.15Q-3.95,9.5 -5.15,10.05L-7.5,10.6Q-10.15,10.4 -11.55,8.75Q-13,7.05 -13,4.75Q-12.75,2.6 -11.1,1.4Q-9.5,0.25 -7.1,0Q-2.75,0.2 0.65,2.9L5.45,6.3L7.35,7.35L9.55,7.8Q11.5,7.55 12.2,6.4Q12.9,5.25 12.65,4.15Q12.3,2.5 10.55,2.45Q9.8,2.55 9.15,3.05L7.35,3.6Q5.65,3.5 5.45,2Q5.55,0.9 6.7,0.45L8.85,0Q11.35,0.1 12.75,1.65Q14.15,3.25 14.3,5.4"
      transform="translate(15, 6) scale(0.85)"
    />
  </SvgIcon>
);

export const InvertedTurnIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M14.3,5.4Q14.35,7.6 12.55,9.05Q10.75,10.55 8.35,10.6Q4.05,10.35 0.75,7.7L-4.15,4.4Q-6.05,2.95 -8.3,2.8Q-9.95,3.05 -10.65,3.95Q-11.35,4.85 -11.3,5.85Q-11.3,6.8 -10.75,7.45Q-10.2,8.15 -9.1,8.15Q-8.35,8.05 -7.75,7.55Q-7.15,7.05 -6.05,7Q-4.6,7 -4.05,8.15Q-3.95,9.5 -5.15,10.05L-7.5,10.6Q-10.15,10.4 -11.55,8.75Q-13,7.05 -13,4.75Q-12.75,2.6 -11.1,1.4Q-9.5,0.25 -7.1,0Q-2.75,0.2 0.65,2.9L5.45,6.3L7.35,7.35L9.55,7.8Q11.5,7.55 12.2,6.4Q12.9,5.25 12.65,4.15Q12.3,2.5 10.55,2.45Q9.8,2.55 9.15,3.05L7.35,3.6Q5.65,3.5 5.45,2Q5.55,0.9 6.7,0.45L8.85,0Q11.35,0.1 12.75,1.65Q14.15,3.25 14.3,5.4"
      transform="translate(15, 6) scale(-0.85, 0.85)"
    />
  </SvgIcon>
);

export const MarcatoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M12 4 L7 12 L17 12 Z" fill="currentColor" />
  </SvgIcon>
);

export const StaccatissimoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M12 4 L11 9 L13 9 Z" fill="currentColor" />
  </SvgIcon>
);

export const StaccatoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="18" r="1.5" fill="currentColor" />
  </SvgIcon>
);

export const AccentIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M7 8 L17 12 L7 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export const TenutoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <line
      x1="7"
      y1="12"
      x2="17"
      y2="12"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export const PortatoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <line
      x1="7"
      y1="14"
      x2="17"
      y2="14"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <circle cx="12" cy="10" r="1.5" fill="currentColor" />
  </SvgIcon>
);

export const FermataIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M6 15 A6 6 0 0 1 18 15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <circle cx="12" cy="14" r="1.5" fill="currentColor" />
  </SvgIcon>
);

/**
 * The fermatas, by how long they hold.
 *
 * All three are the same bow-and-dot with a different bow: rounded says only "pause", angled
 * is a shorter hold and square a longer one, drawn here as SMuFL cuts them.
 */
export const FermataShortIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M5 16 L12 8 L19 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="14" r="1.5" fill="currentColor" />
  </SvgIcon>
);

export const FermataLongIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M5 16 L5 9 L19 9 L19 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="13.5" r="1.5" fill="currentColor" />
  </SvgIcon>
);

export const FermataVeryLongIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M3 17 L3 8 L21 8 L21 17 M6.5 17 L6.5 11 L17.5 11 L17.5 17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="14.5" r="1.4" fill="currentColor" />
  </SvgIcon>
);

/** A hairpin closed on itself: the accent swells inside the note rather than striking it. */
export const SoftAccentIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M4 12 L12 8.5 L20 12 L12 15.5 Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

/** A strong beat: a short wedge leaning into it. */
export const StressIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M9 17 L15.5 7 L13 6.4 Z" fill="currentColor" />
  </SvgIcon>
);

/** A weak beat: the cup, open away from the note. */
export const UnstressIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M7 7 L7 12 Q7 16 12 16 Q17 16 17 12 L17 7"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

/** The slide: two notes below, rising into the one written. */
export const SchleiferIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M3 16 L8 11 L11 14 L16 9 L19 12 L27 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

/** Haydn's sign: a turn crossed by the note it starts from. */
export const HaydnIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M5 13 Q8 6 11.5 10 Q15 14 18.5 10 Q22 6 25 13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M15 3 L15 17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </SvgIcon>
);

/** The long trill of the Baroque table: more peaks than a short one, and no stroke. */
export const TremblementIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 30 20">
    <path
      d="M2 13 L6 7 L10 13 L14 7 L18 13 L22 7 L26 13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

/**
 * A feathered beam, drawn as the reader meets it: a stack that opens one way or the other.
 * The icon is the shape itself, which is the whole of what the sign says.
 */
const featheredBeamPath = (open: 'right' | 'left') =>
  open === 'right'
    ? 'M3 6 L21 6 L21 8 L3 8 Z M3 6.6 L21 10.5 L21 12.5 L3 8.6 Z M3 7.2 L21 15 L21 17 L3 9.2 Z'
    : 'M3 6 L21 6 L21 8 L3 8 Z M3 10.5 L21 6.6 L21 8.6 L3 12.5 Z M3 15 L21 7.2 L21 9.2 L3 17 Z';

export const FeatheredBeamAccelIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d={featheredBeamPath('right')} fill="currentColor" />
  </SvgIcon>
);

export const FeatheredBeamRitIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d={featheredBeamPath('left')} fill="currentColor" />
  </SvgIcon>
);

/** An analysis bracket: a line with its ends turned in toward the music. */
export const BracketLineIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M4 16 L4 8 L20 8 L20 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

/** The plain line an instruction is carried on, with no ends to it. */
export const DashedLineIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M3 12 L21 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeDasharray="4 3"
    />
  </SvgIcon>
);

/** A time signature: standard 4 over 4 meter figures. */
export const TimeSignatureIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <text x="12" y="11" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">
      4
    </text>
    <text x="12" y="21" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">
      4
    </text>
  </SvgIcon>
);

/** A meter struck through: the bar keeps no time signature at all. */
export const UnmeteredIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <text x="12" y="11" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">
      4
    </text>
    <text x="12" y="21" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">
      4
    </text>
    <path d="M4 20 L20 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </SvgIcon>
);

/**
 * A courtesy accidental: a barline, and the reminder in parentheses after it. The octave
 * variant carries a small 8, since it answers the same letter in another octave.
 */
const CourtesyIconBase = ({ octave, ...props }: SvgIconProps & { octave?: boolean }) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M4 4 L4 20" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <text x="15" y="17" textAnchor="middle" fontSize="13" fill="currentColor">
      (♮)
    </text>
    {octave ? (
      <text x="20" y="7" textAnchor="middle" fontSize="7" fontWeight="700" fill="currentColor">
        8
      </text>
    ) : null}
  </SvgIcon>
);

export const CourtesyNextBarIcon = (props: SvgIconProps) => <CourtesyIconBase {...props} />;
export const CourtesyOctavesIcon = (props: SvgIconProps) => <CourtesyIconBase octave {...props} />;

/** A multi-bar rest whose count is not fixed: the bars decide it. */
export const MultiRestAutoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M4 9 L4 15 M20 9 L20 15" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <rect x="4" y="10.5" width="16" height="3" fill="currentColor" />
    <text x="12" y="7.5" textAnchor="middle" fontSize="8" fontWeight="bold" fill="currentColor">
      n
    </text>
  </SvgIcon>
);

/** Two notes tied across a dotted beat line: the rhythm rewritten so the beat shows. */
export const RegroupRhythmIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <ellipse cx="6" cy="17" rx="2.6" ry="1.9" fill="currentColor" transform="rotate(-20 6 17)" />
    <ellipse cx="18" cy="17" rx="2.6" ry="1.9" fill="currentColor" transform="rotate(-20 18 17)" />
    <path
      d="M8.3 16.6 L8.3 4 M20.3 16.6 L20.3 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    <path d="M7 20.5 Q12 23.5 17 20.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path
      d="M12 2 L12 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeDasharray="2 2"
    />
  </SvgIcon>
);

/** A beam group with the second beam broken in the middle and the first carried through. */
export const BeamBreakSecondaryIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M4 5 L4 20 M9.3 5 L9.3 20 M14.7 5 L14.7 20 M20 5 L20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
    <rect x="4" y="4" width="16" height="2.6" fill="currentColor" />
    <rect x="4" y="8.6" width="5.3" height="2.6" fill="currentColor" />
    <rect x="14.7" y="8.6" width="5.3" height="2.6" fill="currentColor" />
  </SvgIcon>
);

/** A crescendo out of nothing: the circle at the hairpin's point. */
export const NienteIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <circle cx="4.5" cy="12" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M21 6 L6.7 12 L21 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export const QUARTER_REST_PATH =
  'M10.4,-7.2Q6.65,-3.15 6.3,0.2Q6.35,2.3 7.6,4.2L10.2,7.65L9.6,8.45Q8.15,7.65 6.8,7.55Q5.5,7.5 4.65,8.75Q3.6,10.6 4.4,12.2Q5.15,13.8 6.1,14.55L5.55,15.35L1.95,12.2Q0.25,10.45 0,8.1Q0.35,4.7 3.85,4.65Q5.2,4.65 6.95,5.6L6.95,5.5L0.65,-2.7Q2.4,-4.2 3.6,-6.25Q4.8,-8.3 4.6,-10.65Q4,-13.05 2.25,-15L3.95,-15L10.4,-7.2';

export const RestIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d={QUARTER_REST_PATH}
      transform="translate(9, 12) scale(0.6)"
      fill="currentColor"
      stroke="none"
    />
  </SvgIcon>
);

export const MultiMeasureRestIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect x="4" y="10" width="16" height="4" fill="currentColor" />
    <text x="12" y="8" textAnchor="middle" fontSize="10" fontWeight="bold" fill="currentColor">
      10
    </text>
  </SvgIcon>
);

export const SegnoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 28">
    <path
      fill="currentColor"
      d="M22.7,10.1Q22.5,11.9 20.45,12Q18.4,11.9 18.25,10.1Q18.4,8.3 20.45,8.15Q22.5,8.3 22.7,10.1M18.9,0.3L21.4,0.3L12.85,12Q15.7,13.4 18.25,15.4Q20.8,17.45 20.95,20.65Q20.9,23.1 19.1,25.1Q17.35,27.1 14.65,27.2Q12.8,27.2 11.25,26.35Q9.75,25.45 9.35,23.75Q9.3,22.75 10,21.95Q10.7,21.2 11.8,21.25Q13.6,21.1 14.15,23.3Q14.4,24.45 14.9,24.75L16,25Q17.95,24.8 18.25,22.25Q18,19.85 15.2,18.4Q12.45,16.95 10.15,15.95L2.45,26.9L0,26.9L8.3,15.2Q5.45,13.8 2.9,11.75Q0.35,9.75 0.2,6.5Q0.25,4.1 2.05,2.1Q3.85,0.15 6.55,0Q8.35,0 9.9,0.85Q11.45,1.75 11.8,3.45Q11.9,4.5 11.15,5.25Q10.45,6 9.35,5.95Q7.5,6.15 6.95,3.9Q6.75,2.75 6.25,2.45L5.2,2.2Q3.2,2.4 2.9,4.95Q3.15,7.4 5.9,8.8L11,11.25L18.9,0.3M2.4,15.2Q4.45,15.35 4.65,17.1Q4.45,18.9 2.4,19.05Q0.35,18.9 0.2,17.1Q0.35,15.35 2.4,15.2"
    />
  </SvgIcon>
);

export const CodaIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 28 30">
    <path
      fill="currentColor"
      d="M14.2,4.95L14.2,13.6L18.3,13.6Q18.45,11.65 17.8,8.4Q17.4,7.1 16.5,6.05Q15.6,4.95 14.2,4.95M22.5,10.35Q23.2,12.15 23.3,13.6L26.8,13.6L26.8,15.35L23.3,15.35Q23.2,16.65 22.5,18.45Q21.85,20.25 20.95,21.45Q19.15,24.15 14.2,25.3L14.2,28.5L12.15,28.5L12.15,25.3Q7.5,24.15 5.7,21.45Q4.7,20.25 4.1,18.45Q3.4,16.65 3.35,15.35L0,15.35L0,13.6L3.35,13.6Q3.4,12.15 4.1,10.35Q4.7,8.45 5.7,7.3Q7.5,4.5 12.15,3.3L12.15,0.15L14.2,0.15L14.2,3.3Q19.15,4.5 20.95,7.3Q21.85,8.45 22.5,10.35M8.8,8.4Q8.2,11.65 8.25,13.6L12.15,13.6L12.15,4.95Q10.8,4.95 10,6.05Q9.1,7.1 8.8,8.4M8.25,15.35Q8.2,17.15 8.8,20.3Q9.1,21.65 10,22.7Q10.8,23.7 12.15,23.7L12.15,15.35L8.25,15.35M14.2,15.35L14.2,23.7Q15.6,23.7 16.5,22.7Q17.4,21.65 17.8,20.3Q18.45,17.15 18.3,15.35L14.2,15.35"
    />
  </SvgIcon>
);

export const TrebleClefIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M16.8,-41.3Q17.85,-39.35 18.65,-36.5Q19.45,-33.75 19.55,-31.35Q19.3,-22.85 12.95,-16.4L14.25,-9.7L15.8,-9.85Q19.7,-9.75 22.1,-6.9Q24.45,-4.05 24.5,-0.1Q24.45,3.15 22.7,5.45Q20.95,7.8 18.05,9.2L19.7,17.3L19.8,19.15Q19.6,25.45 12.95,26.35Q10.35,26.6 8.1,25.05Q5.85,23.5 5.45,20.8Q5.35,18.9 6.35,17.4Q7.4,15.95 9.2,15.65Q10.8,15.5 12,16.65Q13.2,17.75 13.3,19.45Q13.25,21.75 11.75,22.6Q10.25,23.5 9.2,23.25Q9.4,24.25 10.65,24.7L12.85,25Q18.35,24.15 18.45,19.05Q18.5,17.7 18.15,16.15L16.75,9.75L13.15,10.3Q7.85,10.15 4.2,6.4Q0.55,2.65 0,-3.15Q-0.2,-8.95 3.25,-13.5Q6.7,-18 10.6,-21.7Q9.45,-26.05 9.4,-30.55Q9.4,-33.6 10.75,-37.6Q12.1,-41.65 14.9,-43Q15.75,-43.2 16.8,-41.3M15.65,-37.1Q13.2,-36.35 12.15,-33.25Q11.1,-30.2 11.05,-27.75Q11.1,-25.2 11.75,-22.8Q14.2,-24.85 16.05,-27.95Q17.85,-31.1 17.8,-34.55Q17.8,-35.55 17.25,-36.3Q16.7,-37.05 15.65,-37.1M11.05,-2.85Q9.85,-1.35 9.85,0.55Q10.1,3.7 12.95,4.9L13.25,5.3L12.7,5.7Q10.4,4.85 8.95,2.9Q7.5,0.9 7.5,-1.65Q7.6,-4.2 9.2,-6.35Q10.8,-8.45 13.1,-9.35L11.9,-15.4Q8.55,-12.6 5.85,-9.05Q3.15,-5.55 2.95,-0.95Q3.1,3.8 6.25,6.4Q9.45,9.05 13.95,8.9L16.55,8.4L13.95,-4.9Q12.2,-4.35 11.05,-2.85M15.15,-5.05L17.8,8Q21.7,5.85 21.75,1.3Q21.5,-1.55 19.7,-3.25Q17.9,-5 15.15,-5.05"
      transform="translate(8.3, 14.5) scale(0.3)"
      fillRule="evenodd"
      fill="currentColor"
    />
  </SvgIcon>
);

/**
 * Three-sharp key signature (A major / F♯ minor). The sharps sit at
 * F♯ (top line), C♯ (third space), G♯ (above top line) — the standard
 * order and vertical positions used in engraved music.
 */
export const KeySignatureIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Five staff lines */}
    {[6, 9.5, 13, 16.5, 20].map((y) => (
      <line
        key={y}
        x1="1"
        y1={y}
        x2="23"
        y2={y}
        stroke="currentColor"
        strokeWidth="0.6"
        opacity="0.35"
      />
    ))}
    {/* Sharp glyph: two vertical strokes + two slanted bars */}
    {/* Sharp 1 — F♯: centred on top line (y=6) */}
    <g transform="translate(5, 6) scale(0.52)">
      <line x1="-1.8" y1="-5" x2="-1.8" y2="7" stroke="currentColor" strokeWidth="1.6" />
      <line x1="1.8" y1="-7" x2="1.8" y2="5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="-3.5" y1="-0.8" x2="3.5" y2="-2.2" stroke="currentColor" strokeWidth="2.2" />
      <line x1="-3.5" y1="2.8" x2="3.5" y2="1.4" stroke="currentColor" strokeWidth="2.2" />
    </g>
    {/* Sharp 2 — C♯: centred on third space (y=11.25) */}
    <g transform="translate(12, 11.25) scale(0.52)">
      <line x1="-1.8" y1="-5" x2="-1.8" y2="7" stroke="currentColor" strokeWidth="1.6" />
      <line x1="1.8" y1="-7" x2="1.8" y2="5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="-3.5" y1="-0.8" x2="3.5" y2="-2.2" stroke="currentColor" strokeWidth="2.2" />
      <line x1="-3.5" y1="2.8" x2="3.5" y2="1.4" stroke="currentColor" strokeWidth="2.2" />
    </g>
    {/* Sharp 3 — G♯: centred above top line (y=4.25) */}
    <g transform="translate(19, 4.25) scale(0.52)">
      <line x1="-1.8" y1="-5" x2="-1.8" y2="7" stroke="currentColor" strokeWidth="1.6" />
      <line x1="1.8" y1="-7" x2="1.8" y2="5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="-3.5" y1="-0.8" x2="3.5" y2="-2.2" stroke="currentColor" strokeWidth="2.2" />
      <line x1="-3.5" y1="2.8" x2="3.5" y2="1.4" stroke="currentColor" strokeWidth="2.2" />
    </g>
  </SvgIcon>
);

export const RestDurationIcon = ({ duration, ...props }: { duration: Duration } & SvgIconProps) => {
  const glyph: Record<Duration, string> = {
    [Duration.Longa]: '𝄹',
    [Duration.Breve]: '𝄺',
    [Duration.Whole]: '𝄻',
    [Duration.Half]: '𝄼',
    [Duration.Quarter]: '𝄽',
    [Duration.Eighth]: '𝄾',
    [Duration.Sixteenth]: '𝄿',
    [Duration.ThirtySecond]: '𝅀',
    [Duration.SixtyFourth]: '𝅁',
    [Duration.OneHundredTwentyEighth]: '𝅂',
    [Duration.TwoHundredFiftySixth]: '𝅃',
  };

  // Bravura carries the Unicode rest symbols too, in its staff geometry: one em is four
  // spaces and the glyph is centred on its baseline. A text fallback sits on a text baseline.
  const fontReady = useMusicFont();

  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <text
        x="12"
        y={fontReady ? 12 : 18}
        textAnchor="middle"
        fontFamily={fontReady ? MUSIC_FONT_FAMILY : '"Noto Music","Times New Roman",serif'}
        fontSize={fontReady ? 24 : 18}
        fill="currentColor"
      >
        {glyph[duration]}
      </text>
    </SvgIcon>
  );
};

export const DownBowIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M7 14 L7 6 L17 6 L17 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  </SvgIcon>
);

export const UpBowIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M7 6 L12 14 L17 6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

// ─── Playing techniques ───────────────────────────────────────────────────────
// Miniatures of the marks drawn by `drawArticulation` in ArticulationGlyphs:
// a plus for stopped, an open circle for open, and that circle with a stem
// rising from it for snap pizzicato. The natural harmonic uses the same circle
// as `open`, so it is drawn over a small notehead to keep the two apart at
// palette size.

export const SpiccatoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M12 7 L15 17 L9 17 Z" fill="currentColor" />
  </SvgIcon>
);

export const StoppedIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M12 6 L12 18 M6 12 L18 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export const OpenNoteIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="2" />
  </SvgIcon>
);

export const SnapPizzicatoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="14" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <line
      x1="12"
      y1="9.5"
      x2="12"
      y2="3"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export const NaturalHarmonicIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="7" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <ellipse cx="12" cy="16.5" rx="4.2" ry="3" fill="currentColor" />
  </SvgIcon>
);

export const ArpeggioIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M10 2 Q14 4 10 6 Q14 8 10 10 Q14 12 10 14 Q14 16 10 18 Q14 20 10 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export const GlissandoIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M4 18 Q8 16 12 18 Q16 20 20 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export const NOTEHEAD_PATH =
  'M13,-1.55 Q12.8,1.2 10.15,3.15 Q7.4,5.1 4.4,5.2 Q2.5,5.15 1.3,4.2 Q0.05,3.15 0,1.45 Q0.2,-1.15 2.85,-3.1 Q5.45,-5.1 8.25,-5.2 Q10.45,-5.25 11.65,-4.3 Q12.95,-3.45 13,-1.55 Z';
export const FLAG_PATH =
  'M9.65,19.45 Q9.6,22.6 8.45,25.45 L6.2,30 L5.6,30 L7.35,25.85 Q8.3,23.35 8.3,20.5 Q8.15,17.1 6.05,14.4 Q4.9,12.9 3.2,11.9 Q1.5,10.9 -0.2,10.7 L-0.2,11.5 L-1.25,11.5 L-1.25,0 L-0.2,0 L0.35,3.3 Q0.7,5.15 2.2,7.05 L6.8,12.25 Q9.45,15.45 9.65,19.45 Z';

export const NOTE_ICON_SCALE = 0.58;
export const NOTE_ICON_Y_BASE = 17;

export const LongaNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor">
    <path
      d={NOTEHEAD_PATH}
      strokeWidth="1.5"
      transform={`translate(6.5, ${NOTE_ICON_Y_BASE - 6}) scale(${NOTE_ICON_SCALE})`}
    />
    <path
      d="M3.8,5.5 L3.8,16.5 M5.4,5.5 L5.4,16.5 M15.1,5.5 L15.1,16.5 M16.7,5.5 L16.7,19"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </svg>
);

export const BreveNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor">
    <path
      d={NOTEHEAD_PATH}
      strokeWidth="1.5"
      transform={`translate(6.5, ${NOTE_ICON_Y_BASE - 4}) scale(${NOTE_ICON_SCALE})`}
    />
    <path
      d="M3.8,7.5 L3.8,18.5 M5.4,7.5 L5.4,18.5 M15.1,7.5 L15.1,18.5 M16.7,7.5 L16.7,18.5"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </svg>
);

export const WholeNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor">
    <path
      d={NOTEHEAD_PATH}
      strokeWidth="1.5"
      transform={`translate(6.5, ${NOTE_ICON_Y_BASE - 4}) scale(${NOTE_ICON_SCALE})`}
    />
  </svg>
);

export const HalfNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor">
    <path
      d={NOTEHEAD_PATH}
      strokeWidth="1.5"
      transform={`translate(6.3, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M13.8,${NOTE_ICON_Y_BASE} L13.8,3`} stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const QuarterNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path
      d={NOTEHEAD_PATH}
      transform={`translate(6.3, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M13.8,${NOTE_ICON_Y_BASE} L13.8,3`} stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const QuarterNoteDotIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 20" fill="currentColor">
    <path
      d={NOTEHEAD_PATH}
      transform={`translate(5, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M12.5,${NOTE_ICON_Y_BASE} L12.5,3`} stroke="currentColor" strokeWidth="1.5" />
    <circle cx="16" cy={NOTE_ICON_Y_BASE - 1} r="1" />
  </svg>
);

export const QuarterNoteDoubleDotIcon = () => (
  <svg width="20" height="20" viewBox="0 0 28 20" fill="currentColor">
    <path
      d={NOTEHEAD_PATH}
      transform={`translate(4, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M11.5,${NOTE_ICON_Y_BASE} L11.5,3`} stroke="currentColor" strokeWidth="1.5" />
    <circle cx="14.5" cy={NOTE_ICON_Y_BASE - 1} r="1" />
    <circle cx="17.5" cy={NOTE_ICON_Y_BASE - 1} r="1" />
  </svg>
);

export const EighthNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path
      d={NOTEHEAD_PATH}
      transform={`translate(6.3, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M13.8,${NOTE_ICON_Y_BASE} L13.8,3`} stroke="currentColor" strokeWidth="1.5" />
    <path d={FLAG_PATH} transform="translate(14.0, 3) scale(0.45)" />
  </svg>
);

export const SixteenthNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path
      d={NOTEHEAD_PATH}
      transform={`translate(6.3, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M13.8,${NOTE_ICON_Y_BASE} L13.8,3`} stroke="currentColor" strokeWidth="1.5" />
    <path d={FLAG_PATH} transform="translate(14.0, 3) scale(0.45)" />
    <path d={FLAG_PATH} transform="translate(14.0, 8) scale(0.45)" />
  </svg>
);

export const ThirtySecondNoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path
      d={NOTEHEAD_PATH}
      transform={`translate(6.3, ${NOTE_ICON_Y_BASE}) scale(${NOTE_ICON_SCALE})`}
    />
    <path d={`M13.8,${NOTE_ICON_Y_BASE} L13.8,3`} stroke="currentColor" strokeWidth="1.5" />
    <path d={FLAG_PATH} transform="translate(14.0, 2.5) scale(0.4)" />
    <path d={FLAG_PATH} transform="translate(14.0, 7.5) scale(0.4)" />
    <path d={FLAG_PATH} transform="translate(14.0, 12.5) scale(0.4)" />
  </svg>
);

export const SixtyFourthNoteIcon = () => {
  const scale = NOTE_ICON_SCALE * 0.9;
  const y = NOTE_ICON_Y_BASE + 1;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
      <path d={NOTEHEAD_PATH} transform={`translate(6.3, ${y}) scale(${scale})`} />
      <path d={`M13.1,${y} L13.1,2`} stroke="currentColor" strokeWidth="1.5" />
      <path d={FLAG_PATH} transform="translate(13.4, 2) scale(0.38)" />
      <path d={FLAG_PATH} transform="translate(13.4, 6) scale(0.38)" />
      <path d={FLAG_PATH} transform="translate(13.4, 10) scale(0.38)" />
      <path d={FLAG_PATH} transform="translate(13.4, 14) scale(0.38)" />
    </svg>
  );
};

export const OneHundredTwentyEighthNoteIcon = () => {
  const scale = NOTE_ICON_SCALE * 0.83;
  const y = NOTE_ICON_Y_BASE + 2;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
      <path d={NOTEHEAD_PATH} transform={`translate(6.3, ${y}) scale(${scale})`} />
      <path d={`M12.5,${y} L12.5,1`} stroke="currentColor" strokeWidth="1.5" />
      <path d={FLAG_PATH} transform="translate(12.8, 1) scale(0.35)" />
      <path d={FLAG_PATH} transform="translate(12.8, 4.5) scale(0.35)" />
      <path d={FLAG_PATH} transform="translate(12.8, 8) scale(0.35)" />
      <path d={FLAG_PATH} transform="translate(12.8, 11.5) scale(0.35)" />
      <path d={FLAG_PATH} transform="translate(12.8, 15) scale(0.35)" />
    </svg>
  );
};

export const TwoHundredFiftySixthNoteIcon = () => {
  const scale = NOTE_ICON_SCALE * 0.76;
  const y = NOTE_ICON_Y_BASE + 3;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
      <path d={NOTEHEAD_PATH} transform={`translate(6.3, ${y}) scale(${scale})`} />
      <path d={`M12.0,${y} L12.0,1`} stroke="currentColor" strokeWidth="1.5" />
      <path d={FLAG_PATH} transform="translate(12.3, 1) scale(0.32)" />
      <path d={FLAG_PATH} transform="translate(12.3, 4) scale(0.32)" />
      <path d={FLAG_PATH} transform="translate(12.3, 7) scale(0.32)" />
      <path d={FLAG_PATH} transform="translate(12.3, 10) scale(0.32)" />
      <path d={FLAG_PATH} transform="translate(12.3, 13) scale(0.32)" />
      <path d={FLAG_PATH} transform="translate(12.3, 16) scale(0.32)" />
    </svg>
  );
};

export const getNoteIcon = (id: string) => {
  switch (id) {
    case 'longa':
      return <LongaNoteIcon />;
    case 'breve':
      return <BreveNoteIcon />;
    case 'whole':
      return <WholeNoteIcon />;
    case 'half':
      return <HalfNoteIcon />;
    case 'quarter':
      return <QuarterNoteIcon />;
    case 'eighth':
      return <EighthNoteIcon />;
    case 'sixteenth':
      return <SixteenthNoteIcon />;
    case 'thirtysecond':
      return <ThirtySecondNoteIcon />;
    case 'sixtyfourth':
      return <SixtyFourthNoteIcon />;
    case '128th':
      return <OneHundredTwentyEighthNoteIcon />;
    case '256th':
      return <TwoHundredFiftySixthNoteIcon />;
    default:
      return null;
  }
};

// ─── Jazz inflections ─────────────────────────────────────────────────────────
// Miniatures of the engraved marks: a rising curve for doit and scoop, the same
// curve flipped for plop, and a wavy diagonal for fall. Drawn against a small
// notehead dot so the direction of the bend — into the note or away from it —
// reads at palette size.

const JazzIconFrame = ({ children }: { children: React.ReactNode }) => (
  <SvgIcon viewBox="0 0 24 24" sx={{ fontSize: 20 }}>
    {children}
  </SvgIcon>
);

const jazzHead = (cx: number) => <ellipse cx={cx} cy="14" rx="3" ry="2.2" fill="currentColor" />;

export const DoitIcon = () => (
  <JazzIconFrame>
    {jazzHead(7)}
    <path
      d="M11,13 Q17,12 19,5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </JazzIconFrame>
);

export const FallIcon = () => (
  <JazzIconFrame>
    {jazzHead(7)}
    <path
      d="M11,13 q2,2 4,2 t4,4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </JazzIconFrame>
);

export const ScoopIcon = () => (
  <JazzIconFrame>
    {jazzHead(17)}
    <path
      d="M5,20 Q7,15 13,14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </JazzIconFrame>
);

export const PlopIcon = () => (
  <JazzIconFrame>
    {jazzHead(17)}
    <path
      d="M5,5 Q7,12 13,13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </JazzIconFrame>
);

/**
 * A miniature of the measure-repeat sign: one slash per repeated bar with the
 * two dots, and the count above for the multi-bar forms.
 */
export const MeasureRepeatIcon = ({ bars = 1 }: { bars?: number }) => {
  const slashes = bars === 1 ? [12] : bars === 2 ? [9, 15] : [6, 10, 14, 18];
  return (
    <SvgIcon viewBox="0 0 24 24" sx={{ fontSize: 22 }}>
      {slashes.map((cx) => (
        <path
          key={cx}
          d={`M${cx - 3},17 L${cx + 3},9 L${cx + 4.6},9 L${cx - 1.4},17 Z`}
          fill="currentColor"
        />
      ))}
      <circle cx={slashes[0] - 3.4} cy="10.6" r="1.25" fill="currentColor" />
      <circle cx={slashes[slashes.length - 1] + 4.4} cy="15.4" r="1.25" fill="currentColor" />
      {bars > 1 && (
        <text
          x="12"
          y="6.6"
          textAnchor="middle"
          fontFamily="serif"
          fontSize="8"
          fontWeight="bold"
          fill="currentColor"
        >
          {bars}
        </text>
      )}
    </SvgIcon>
  );
};

export const getArticulationIcon = (id: string, label?: string) => {
  switch (id) {
    case 'staccatissimo':
      return <StaccatissimoIcon />;
    case 'staccato':
      return <StaccatoIcon />;
    case 'accent':
      return <AccentIcon />;
    case 'tenuto':
      return <TenutoIcon />;
    case 'marcato':
      return <MarcatoIcon />;
    case 'portato':
      return <PortatoIcon />;
    case 'spiccato':
      return <SpiccatoIcon />;
    case 'stopped':
      return <StoppedIcon />;
    case 'openNote':
    case 'open':
      return <OpenNoteIcon />;
    case 'snapPizzicato':
      return <SnapPizzicatoIcon />;
    case 'harmonicNatural':
      return <NaturalHarmonicIcon />;

    case 'upbow':
      return <UpBowIcon />;
    case 'downbow':
      return <DownBowIcon />;
    case 'fermata':
      return <FermataIcon />;
    case 'fermataShort':
      return <FermataShortIcon />;
    case 'fermataLong':
      return <FermataLongIcon />;
    case 'fermataVeryLong':
      return <FermataVeryLongIcon />;
    case 'softAccent':
      return <SoftAccentIcon />;
    case 'stress':
      return <StressIcon />;
    case 'unstress':
      return <UnstressIcon />;
    case 'doit':
      return <DoitIcon />;
    case 'fall':
      return <FallIcon />;
    case 'scoop':
      return <ScoopIcon />;
    case 'plop':
      return <PlopIcon />;
    default:
      return label || null;
  }
};

export const getOrnamentIcon = (id: string, label?: string) => {
  switch (id) {
    case 'trill':
      return <TrillIcon />;
    case 'mordent':
      return <MordentIcon />;
    case 'invertedmordent':
      return <InvertedMordentIcon />;
    case 'turn':
      return <TurnIcon />;
    case 'invertedturn':
      return <InvertedTurnIcon />;
    case 'delayedturn':
      return <TurnIcon />;
    case 'schleifer':
      return <SchleiferIcon />;
    case 'haydn':
      return <HaydnIcon />;
    case 'tremblement':
      return <TremblementIcon />;
    case 'tremolo1':
      return <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>/</Box>;
    case 'tremolo2':
      return <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>//</Box>;
    case 'tremolo3':
      return <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>///</Box>;
    case 'tremolo4':
      return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>////</Box>;
    case 'tremolomeasured1':
      return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>m/</Box>;
    case 'tremolomeasured2':
      return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>m//</Box>;
    case 'tremolomeasured3':
      return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>m///</Box>;
    case 'tremolomeasured4':
      return <Box sx={{ fontSize: '0.9rem', fontWeight: 700 }}>m////</Box>;
    default:
      return label || null;
  }
};

export const SlurIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M3 16 C 8 8, 16 8, 21 16 C 16 11, 8 11, 3 16 Z" fill="currentColor" />
  </SvgIcon>
);

export const TieIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path d="M3 10 C 8 18, 16 18, 21 10 C 16 13, 8 13, 3 10 Z" fill="currentColor" />
  </SvgIcon>
);

/**
 * Laissez vibrer: a tie that starts and never ends, so the note rings on.
 *
 * Drawn as the notehead plus an open curve trailing away, which is what the
 * score renders — deliberately not the closed arc of `TieIcon`, since the whole
 * point of the marking is that it has no far end.
 */
export const LaissezVibrerIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <ellipse cx="7" cy="12" rx="4" ry="3" transform="rotate(-18 7 12)" fill="currentColor" />
    <path
      d="M12 14 Q 16.5 18, 21 15.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </SvgIcon>
);

// ─── Barlines ─────────────────────────────────────────────────────────────────
// Bar widths and gaps are the engraving glyph's own: 1 staff space = 10.15
// units, a thin bar is 1.75 wide, and the two thin bars of a double barline sit
// 1.4 apart. Only the height is cut down from the glyph's full 40.6 (4 staff
// spaces) to 28, so the hairlines get enough pixels at palette size to read as
// separate lines instead of merging into one thick smudge.

const BARLINE_TOP = 2;
const BARLINE_BOTTOM = 30;

const BarlineIconFrame = ({ children, ...props }: { children: React.ReactNode } & SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 20 32">
    {children}
  </SvgIcon>
);

/** A single bar spanning the staff, `width` wide, with its left edge at `x`. */
const barlineBar = (x: number, width: number) => (
  <rect
    x={x}
    y={BARLINE_TOP}
    width={width}
    height={BARLINE_BOTTOM - BARLINE_TOP}
    fill="currentColor"
    stroke="none"
  />
);

export const SingleBarlineIcon = (props: SvgIconProps) => (
  <BarlineIconFrame {...props}>{barlineBar(9.125, 1.75)}</BarlineIconFrame>
);

export const DoubleBarlineIcon = (props: SvgIconProps) => (
  // Two thin bars, 1.4 apart — the light-light glyph.
  <BarlineIconFrame {...props}>
    {barlineBar(7.55, 1.75)}
    {barlineBar(10.7, 1.75)}
  </BarlineIconFrame>
);

export const FinalBarlineIcon = (props: SvgIconProps) => (
  // Thin bar then a 0.4-staff-space heavy bar — the light-heavy glyph.
  <BarlineIconFrame {...props}>
    {barlineBar(6.01, 1.75)}
    {barlineBar(9.93, 4.06)}
  </BarlineIconFrame>
);

export const DottedBarlineIcon = (props: SvgIconProps) => (
  // Same hairline width as a single bar, broken into dots.
  <BarlineIconFrame {...props}>
    <line
      x1="10"
      y1={BARLINE_TOP}
      x2="10"
      y2={BARLINE_BOTTOM}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeDasharray="0.1 4"
    />
  </BarlineIconFrame>
);

export const DashedBarlineIcon = (props: SvgIconProps) => (
  <BarlineIconFrame {...props}>
    <line
      x1="10"
      y1={BARLINE_TOP}
      x2="10"
      y2={BARLINE_BOTTOM}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeDasharray="5 3.5"
    />
  </BarlineIconFrame>
);

export const HeavyBarlineIcon = (props: SvgIconProps) => (
  // The 0.4-staff-space heavy bar on its own — the same weight the final
  // barline uses for its second stroke.
  <BarlineIconFrame {...props}>{barlineBar(7.97, 4.06)}</BarlineIconFrame>
);

export const TickBarlineIcon = (props: SvgIconProps) => (
  // A short stroke hanging from the top line, as the score draws it.
  <BarlineIconFrame {...props}>
    <rect x="9.125" y={BARLINE_TOP} width="1.75" height="8" fill="currentColor" />
    <line
      x1="4"
      y1={BARLINE_TOP}
      x2="16"
      y2={BARLINE_TOP}
      stroke="currentColor"
      strokeWidth="0.9"
      opacity="0.35"
    />
  </BarlineIconFrame>
);

export const ShortBarlineIcon = (props: SvgIconProps) => (
  // Spans the middle two spaces rather than the whole staff.
  <BarlineIconFrame {...props}>
    <rect
      x="9.125"
      y={BARLINE_TOP + 7}
      width="1.75"
      height={BARLINE_BOTTOM - BARLINE_TOP - 14}
      fill="currentColor"
    />
  </BarlineIconFrame>
);

export const HiddenBarlineIcon = (props: SvgIconProps) => (
  <BarlineIconFrame {...props}>
    <line
      x1="10"
      y1={BARLINE_TOP}
      x2="10"
      y2={BARLINE_BOTTOM}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeDasharray="3 3"
      opacity="0.45"
    />
  </BarlineIconFrame>
);

export const BarlineFermataIcon = (props: SvgIconProps) => (
  <BarlineIconFrame {...props}>
    <path
      d="M5 8 A5 4.2 0 0 1 15 8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <circle cx="10" cy="7.5" r="1.2" fill="currentColor" />
    <rect x="9.125" y={10.5} width="1.75" height={BARLINE_BOTTOM - 10.5} fill="currentColor" />
  </BarlineIconFrame>
);

// ─── Tuplets ──────────────────────────────────────────────────────────────────
// Standard musical tuplet bracket with downward legs and a centered numeral
// in music notation serif/italic typography.

export interface TupletIconProps extends SvgIconProps {
  value?: string | number;
}

/** Where the tuplet bracket's horizontal runs, and the numeral is centred on it. */
const TUPLET_BRACKET_Y = 9.5;

/**
 * The numeral a tuplet bracket carries, in Bravura's tuplet figures when the font is there.
 *
 * At 24px one staff space is 6px, and a tuplet figure is 1.5 spaces tall sitting on its
 * baseline — so a baseline 4.5px below the bracket centres the figure on it. `n` and `m` have
 * no SMuFL glyph, so a custom ratio sets those two letters in serif italic around the font's
 * own colon.
 */
const TupletNumeral = ({ value, opacity }: { value: string; opacity?: number }) => {
  const fontReady = useMusicFont();

  if (!fontReady) {
    return (
      <text
        x="12"
        y={TUPLET_BRACKET_Y + 1.5}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily='"Times New Roman", Georgia, serif'
        fontStyle="italic"
        fontWeight="bold"
        fontSize={value.length > 2 ? 10.5 : value.length > 1 ? 11 : 13}
        fill="currentColor"
        opacity={opacity}
      >
        {value}
      </text>
    );
  }

  const isRatioOfLetters = /[a-z]/i.test(value);
  const figureSize = value.length > 2 ? 18 : 24;
  return (
    <text
      x="12"
      y={TUPLET_BRACKET_Y + figureSize * 0.1875}
      textAnchor="middle"
      fontSize={figureSize}
      fill="currentColor"
      opacity={opacity}
    >
      {[...value].map((ch, i) =>
        /\d/.test(ch) ? (
          <tspan key={i} fontFamily={MUSIC_FONT_FAMILY}>
            {TUPLET_FIGURE(Number(ch))}
          </tspan>
        ) : ch === ':' ? (
          <tspan key={i} fontFamily={MUSIC_FONT_FAMILY}>
            {TUPLET_COLON}
          </tspan>
        ) : (
          <tspan
            key={i}
            fontFamily='"Times New Roman", Georgia, serif'
            fontStyle="italic"
            fontWeight="bold"
            fontSize={isRatioOfLetters ? figureSize * 0.55 : undefined}
          >
            {ch}
          </tspan>
        ),
      )}
    </text>
  );
};

const TUPLET_FIGURE = (digit: number) => String.fromCharCode(0xe880 + digit);
const TUPLET_COLON = '\uE88A';

const tupletBracketHalf = (d: string) => (
  <path
    d={d}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="square"
    strokeLinejoin="miter"
  />
);

export const TupletIcon = ({ value = '3', ...props }: TupletIconProps) => {
  const str = String(value);
  const isCustomRatio = str.includes(':') || str.length > 2;
  const isMultiChar = str.length > 1;

  // The gap in the bracket widens with the numeral it frames.
  const [leftX, leftGapEnd, rightGapStart, rightX] = isCustomRatio
    ? [1.5, 3.2, 20.8, 22.5]
    : isMultiChar
      ? [2.0, 4.5, 19.5, 22.0]
      : [2.5, 6.8, 17.2, 21.5];

  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      {tupletBracketHalf(`M ${leftX} 16 V ${TUPLET_BRACKET_Y} H ${leftGapEnd}`)}
      <TupletNumeral value={str} />
      {tupletBracketHalf(`M ${rightGapStart} ${TUPLET_BRACKET_Y} H ${rightX} V 16`)}
    </SvgIcon>
  );
};

/**
 * How a tuplet is shown: the figure, the bracket, both or neither.
 *
 * The icon draws the style it will apply rather than a generic badge, so the button says what
 * the group is set to at a glance — a bracket with a 3, a bare 3, or a 3 struck through.
 */
export type TupletStyle = 'bracket' | 'number' | 'none';

export const TupletStyleIcon = ({
  style = 'bracket',
  ...props
}: SvgIconProps & { style?: TupletStyle }) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {style === 'bracket' && (
      <>
        {tupletBracketHalf(`M 2.5 16 V ${TUPLET_BRACKET_Y} H 6.8`)}
        {tupletBracketHalf(`M 17.2 ${TUPLET_BRACKET_Y} H 21.5 V 16`)}
      </>
    )}
    <TupletNumeral value="3" opacity={style === 'none' ? 0.45 : 1} />
    {style === 'none' && (
      <path
        d="M 4 18 L 20 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    )}
  </SvgIcon>
);

export const TripletIcon = (props: SvgIconProps) => <TupletIcon value="3" {...props} />;
export const QuintupletIcon = (props: SvgIconProps) => <TupletIcon value="5" {...props} />;
export const SextupletIcon = (props: SvgIconProps) => <TupletIcon value="6" {...props} />;
export const SeptupletIcon = (props: SvgIconProps) => <TupletIcon value="7" {...props} />;
export const NonupletIcon = (props: SvgIconProps) => <TupletIcon value="9" {...props} />;
export const CustomTupletIcon = (props: SvgIconProps) => <TupletIcon value="n:m" {...props} />;

// ─── Palette rail ─────────────────────────────────────────────────────────────
// The rail mixed Heroicons outlines with filled music glyphs and plain text
// ("mf", "Ped.", "Ag", a bare ">"). These are drawn to the Heroicons outline
// grid — 24px box, 1.5 stroke, round caps — so they sit with the Document,
// Pencil and Puzzle icons as one set.

const RailIconFrame = ({ children, ...props }: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </g>
  </SvgIcon>
);

/** Measures: a staff with a barline through it. */
export const RailMeasuresIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M3 5h18M3 9.5h18M3 14h18M3 18.5h18" />
    <path d="M12.5 5v13.5" />
  </RailIconFrame>
);

/** Expression: a crescendo hairpin — dynamics and articulation. */
export const RailExpressionIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M20.5 6.5 3.5 12l17 5.5" />
  </RailIconFrame>
);

/** Ornaments: a mordent. */
export const RailOrnamentsIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="m2.5 14 3.2-4.5 3.1 4.5 3.2-4.5 3.1 4.5 3.2-4.5 3.2 4.5" />
    <path d="M12 5.5v13" />
  </RailIconFrame>
);

/** Lines: a pedal bracket with a change notch — the spanners that run under a passage. */
export const RailLinesIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M3.5 8.5v7.5h7l2-4 2 4h6V8.5" />
  </RailIconFrame>
);

/** Text: a serifed capital T. */
export const RailTextIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M5 7.5V5h14v2.5M12 5v14M9 19h6" />
  </RailIconFrame>
);

/** Guitar tab: tab lines with fret numbers standing on them. */
/** A snare drum seen from the side, with a pair of sticks — the Drum kit palette. */
export const RailDrumIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <ellipse cx="11" cy="12" rx="7" ry="2.5" />
    <path d="M4 12v5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-5" />
    <path d="M7.5 14.3v4.5M11 14.5v5M14.5 14.3v4.5" />
    <path d="M14 9.5l6-5.5M17 10.5l4-3.5" />
  </RailIconFrame>
);

export const RailTabIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M3 6h18M3 10h4.5m3 0H21M3 14h9m3 0h6M3 18h18" />
    <circle cx="9" cy="10" r="1.6" />
    <circle cx="13.5" cy="14" r="1.6" />
  </RailIconFrame>
);

/** Repeats & Bars: a clean :|| repeat sign (two dots and double barline). */
export const RailRepeatsIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <circle cx="6.5" cy="9" r="1.25" />
    <circle cx="6.5" cy="15" r="1.25" />
    <path d="M12.5 5v14" />
    <rect x="16.25" y="5" width="2.25" height="14" rx="0.6" />
  </RailIconFrame>
);

/** Lock System: an outlined padlock over horizontal system staff lines. */
export const LockSystemIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M2.5 7h4M17.5 7h4M2.5 12h2.5M19 12h2.5M2.5 17h2.5M19 17h2.5" />
    <rect x="7" y="10.5" width="10" height="8.5" rx="1.8" />
    <path d="M9 10.5V7.8a3 3 0 0 1 6 0v2.7" />
    <path d="M12 14v2" />
  </RailIconFrame>
);

/** Lock Page: an outlined page frame with an outlined padlock. */
export const LockPageIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M9 19H5.5A1.5 1.5 0 0 1 4 17.5v-11A1.5 1.5 0 0 1 5.5 5h7.8L17 8.7V10" />
    <path d="M13 5v3.5h3.5" />
    <rect x="11.5" y="13.5" width="8.5" height="6.5" rx="1.5" />
    <path d="M13.5 13.5v-1.8a2.25 2.25 0 0 1 4.5 0v1.8" />
  </RailIconFrame>
);

/** System Dividers: the engraved double slash (//) between two system lines. */
export const SystemDividerIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <path d="M3 5h18M3 19h18" />
    <path d="M8.5 15.5 12.5 8.5M12.5 15.5 16.5 8.5" />
  </RailIconFrame>
);

/** Flatten Beam: two stems joined by a horizontal flat beam. */
export const FlattenBeamIcon = (props: SvgIconProps) => (
  <RailIconFrame {...props}>
    <rect x="5" y="5.5" width="14" height="2.5" rx="0.5" />
    <path d="M6.5 8v9.5M17.5 8v9.5" />
    <ellipse cx="5" cy="18" rx="2" ry="1.3" />
    <ellipse cx="16" cy="18" rx="2" ry="1.3" />
  </RailIconFrame>
);
