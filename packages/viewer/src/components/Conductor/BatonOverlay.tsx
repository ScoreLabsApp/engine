import { Box, keyframes } from '@mui/material';
import React from 'react';

export interface BatonOverlayProps {
  /** Goes up by one on every beat you give; each one swings the baton. */
  strikes: number;
  /** Whether that beat landed with the music: the tip glows warmer when it was off. */
  onBeat: boolean | null;
  reduceMotion: boolean;
}

// The tip drops to the beat and bounces back, as a real baton does.
const swing = keyframes`
  0% { transform: rotate(0deg); }
  28% { transform: rotate(-17deg); }
  55% { transform: rotate(4deg); }
  100% { transform: rotate(0deg); }
`;

const flash = keyframes`
  0% { opacity: 1; }
  100% { opacity: 0.25; }
`;

/**
 * Your own hand and baton, seen from the podium in the corner of the stage. It's the reminder
 * that you are the one conducting: every beat you give (Space, a tap, the camera) swings it.
 */
export function BatonOverlay({
  strikes,
  onBeat,
  reduceMotion,
}: BatonOverlayProps): React.JSX.Element {
  const glow = onBeat === false ? '#fb923c' : '#fde68a';
  const animate = strikes > 0;

  return (
    <Box
      aria-hidden
      data-testid="baton"
      sx={{
        position: 'absolute',
        right: { xs: '2%', sm: '9%' },
        bottom: 0,
        height: { xs: '34%', sm: '44%' },
        aspectRatio: '1',
        pointerEvents: 'none',
        zIndex: 6,
      }}
    >
      <Box
        // A new key restarts the swing on every beat.
        key={strikes}
        component="svg"
        viewBox="0 0 300 300"
        sx={{
          width: '100%',
          height: '100%',
          overflow: 'visible',
          transformOrigin: '76% 84%',
          animation:
            animate && !reduceMotion ? `${swing} 0.42s cubic-bezier(.2,.7,.3,1)` : undefined,
          filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.55))',
        }}
      >
        {/* The tip's glow, brightest just after the beat. */}
        <circle
          cx={44}
          cy={52}
          r={20}
          fill={glow}
          opacity={0.35}
          style={{
            filter: 'blur(6px)',
            animation: animate ? `${flash} 0.6s ease-out forwards` : undefined,
          }}
        />
        {/* The shaft, white and tapering to the tip. */}
        <path d="M44 52 L214 236 L222 228 Z" fill="#f8fafc" />
        <circle cx={44} cy={52} r={3} fill="#fff" />
        {/* The cork handle. */}
        <ellipse cx={226} cy={242} rx={20} ry={11} transform="rotate(47 226 242)" fill="#c69a63" />
        {/* The hand round it, a white cuff and a dark sleeve running off the corner. */}
        <path d="M236 228 q26 -6 34 14 q6 18 -10 30 l-30 -6 q-14 -20 6 -38 z" fill="#e0b896" />
        <path d="M244 276 l40 -26 l22 30 l-38 26 z" fill="#f1f5f9" />
        <path d="M262 300 l40 -26 l40 60 l-50 30 z" fill="#111827" />
      </Box>
    </Box>
  );
}
