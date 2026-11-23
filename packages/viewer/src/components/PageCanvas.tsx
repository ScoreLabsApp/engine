import { Box } from '@mui/material';
import React, { useEffect, useRef } from 'react';

import { LayoutConfig } from '../../layouts/LayoutConfig';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { NoteSelection } from '../hooks/types';
import { useMusicFont } from '../hooks/useMusicFont';

interface PageCanvasProps {
  score: Score;
  layout: ScoreLayout;
  pageIndex: number;
  zoomLevel: number;
  layoutConfig: LayoutConfig;
  selection: NoteSelection[];
  onMouseDown: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  onMouseMove: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  onMouseUp: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  onMouseLeave: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  width?: number;
  height?: number;
  style?: React.CSSProperties;
}

export function PageCanvas({
  score,
  layout,
  pageIndex,
  zoomLevel,
  layoutConfig,
  selection,
  onMouseDown,
  onMouseMove,
  onMouseUp,
  onMouseLeave,
  style,
}: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const interactiveCanvasRef = useRef<HTMLCanvasElement>(null);

  const musicFontReady = useMusicFont();

  // Render score
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size
    const pageLayout = layout.pages[pageIndex];

    if (pageLayout) {
      canvas.width = pageLayout.width;
      canvas.height = pageLayout.height;
    } else {
      // Fallback or empty
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    // Create renderer at native resolution (zoom is handled visually)
    const renderer = new ScoreRenderer(ctx, {
      ...layoutConfig,
    });

    ctx.save();
    renderer.render(score, layout, pageIndex);
    ctx.restore();
    // Repaint with the engraved glyphs once the music font has arrived.
  }, [score, layout, pageIndex, zoomLevel, layoutConfig, musicFontReady]);

  return (
    <div style={{ position: 'relative', ...style }}>
      <Box
        component="canvas"
        ref={canvasRef}
        data-page-index={pageIndex}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseLeave}
        sx={{
          display: 'block',
          borderRadius: '2px',
          cursor: 'pointer',
          bgcolor: 'background.paper',
          boxShadow: (theme) =>
            theme.palette.mode === 'dark'
              ? '0 4px 20px rgba(0,0,0,0.5)'
              : '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
          transition: 'background-color 0.2s',
        }}
      />
      {/* Interactive canvas could be here for drag selection overlay */}
    </div>
  );
}
