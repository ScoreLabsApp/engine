import { Close } from '@mui/icons-material';
import { Box, IconButton, Paper, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PitchDetector } from '../../audio/PitchDetector';
import { midiNoteName } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';

interface HummingVisualizerProps {
  detector: PitchDetector | null;
  midiNumber: number | null;
  /** Cents deviation from the nearest semitone (-50..+50), or null when unvoiced. */
  cents?: number | null;
  /** Pitch clarity 0..1. */
  clarity?: number;
  /** Called when the user dismisses the panel. */
  onStop?: () => void;
}

export function HummingVisualizer({
  detector,
  midiNumber,
  cents = null,
  clarity = 0,
  onStop,
}: HummingVisualizerProps): React.JSX.Element {
  const { t, noteNameStyle } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(undefined);
  const levelBarRef = useRef<HTMLDivElement>(null);

  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragState = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(
    null,
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent) => {
      dragState.current = {
        startX: event.clientX,
        startY: event.clientY,
        baseX: offset.x,
        baseY: offset.y,
      };
      (event.target as HTMLElement).setPointerCapture(event.pointerId);
    },
    [offset],
  );

  const handlePointerMove = useCallback((event: React.PointerEvent) => {
    if (!dragState.current) return;
    setOffset({
      x: dragState.current.baseX + (event.clientX - dragState.current.startX),
      y: dragState.current.baseY + (event.clientY - dragState.current.startY),
    });
  }, []);

  const handlePointerUp = useCallback((event: React.PointerEvent) => {
    dragState.current = null;
    (event.target as HTMLElement).releasePointerCapture(event.pointerId);
  }, []);

  useEffect(() => {
    function animate() {
      requestRef.current = requestAnimationFrame(animate);
      if (!canvasRef.current || !detector) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const audioData = detector.getTimeDomainData();
      if (!audioData) return;

      const width = canvas.width;
      const height = canvas.height;

      ctx.clearRect(0, 0, width, height);
      ctx.beginPath();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;

      const step = width / audioData.length;

      for (let i = 0; i < audioData.length; i++) {
        const x = i * step;
        const y = (audioData[i] + 1) * (height / 2);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (levelBarRef.current) {
        levelBarRef.current.style.transform = `scaleX(${detector.getInputLevel().toFixed(3)})`;
      }
    }

    requestRef.current = requestAnimationFrame(animate);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [detector]);

  const noteName = useMemo(() => {
    if (midiNumber === null) return '--';
    return midiNoteName(midiNumber, noteNameStyle);
  }, [midiNumber, noteNameStyle]);

  // Tuning needle: map -50..+50 cents onto 0..100% of the meter width.
  const needlePercent = cents === null ? 50 : Math.max(0, Math.min(100, 50 + cents));
  const inTune = cents !== null && Math.abs(cents) <= 15;

  return (
    <Paper
      elevation={8}
      sx={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        transform: `translate(${offset.x}px, ${offset.y}px)`,
        width: 200,
        bgcolor: 'background.paper',
        backgroundImage: 'none',
        border: '2px solid #f97316',
        borderRadius: 3,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 5000,
      }}
    >
      <Box
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 1,
          py: 0.25,
          cursor: 'grab',
          touchAction: 'none',
          '&:active': { cursor: 'grabbing' },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Box
            sx={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              bgcolor: clarity >= 0.92 ? 'success.main' : 'text.disabled',
            }}
          />
          <Typography
            variant="caption"
            sx={{ fontWeight: 700, letterSpacing: 0.5, color: 'text.secondary' }}
          >
            HUM
          </Typography>
        </Box>
        {onStop && (
          <IconButton size="small" onClick={onStop} sx={{ p: 0.25 }} aria-label={t.stopHumming}>
            <Close sx={{ fontSize: 16 }} />
          </IconButton>
        )}
      </Box>

      <Box sx={{ position: 'relative', height: 52, borderTop: 1, borderColor: 'divider' }}>
        <canvas ref={canvasRef} width={200} height={52} style={{ width: '100%', height: '100%' }} />
        {/* Mic input level */}
        <Box
          sx={{
            position: 'absolute',
            left: 0,
            bottom: 0,
            width: '100%',
            height: 3,
            bgcolor: 'action.hover',
          }}
        >
          <Box
            ref={levelBarRef}
            sx={{
              width: '100%',
              height: '100%',
              bgcolor: '#f97316',
              transformOrigin: 'left',
              transform: 'scaleX(0)',
            }}
          />
        </Box>
      </Box>

      {/* Tuning meter */}
      <Box
        sx={{
          position: 'relative',
          height: 6,
          bgcolor: 'action.hover',
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            left: '50%',
            top: 0,
            width: '1px',
            height: '100%',
            bgcolor: 'text.disabled',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            left: `${needlePercent}%`,
            top: 0,
            width: 3,
            height: '100%',
            transform: 'translateX(-50%)',
            bgcolor: inTune ? 'success.main' : 'warning.main',
            transition: 'left 80ms linear',
          }}
        />
      </Box>

      <Box
        sx={{
          bgcolor: '#f97316',
          color: 'white',
          py: 0.5,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'baseline',
          gap: 0.75,
          fontWeight: 800,
          letterSpacing: 1,
        }}
      >
        <span style={{ fontSize: '1rem' }}>{noteName}</span>
        <span style={{ fontSize: '0.7rem', opacity: 0.85 }}>
          {cents === null ? '' : `${cents > 0 ? '+' : ''}${cents}¢`}
        </span>
      </Box>
    </Paper>
  );
}
