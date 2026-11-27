import { CompareArrows, DragIndicator, NearMeOutlined, TextFields } from '@mui/icons-material';
import { Box, Divider, IconButton, Paper, Tooltip, Typography } from '@mui/material';
import React, { useRef, useState } from 'react';

import type { InkGlyph } from '../../layouts/LayoutConfig';
import { useTranslation } from '../contexts/LanguageContext';
import { trackEditorAction } from '../services/analytics';
import { InkGlyphSvg } from './handwriting';
import {
  INK_ACCIDENTAL_GLYPHS,
  INK_NOTE_GLYPHS,
  INK_REST_GLYPHS,
  REVIEW_COLORS,
  type ReviewTool,
} from './reviewModel';

interface ReviewDockProps {
  tool: ReviewTool;
  onToolChange: (tool: ReviewTool) => void;
  penColor: string;
  onPenColorChange: (color: string) => void;
  /** Bars the student changed from the original; null while unknown, so no button. */
  changedCount?: number | null;
  showChanges?: boolean;
  onShowChangesChange?: (show: boolean) => void;
}

/** A glyph as a 28px button face, drawn with the same pen as on the score. */
function GlyphIcon({ glyph, color }: { glyph: InkGlyph; color: string }): React.JSX.Element {
  const ls = 5;
  const isNote = INK_NOTE_GLYPHS.includes(glyph);
  return (
    <svg width={22} height={24} viewBox="-11 -12 22 24" aria-hidden>
      <InkGlyphSvg
        glyph={glyph}
        x={isNote ? -1.5 : 0}
        y={isNote && glyph !== 'whole' ? 6 : 0}
        ls={ls}
        staffPos={-1}
        color={color}
        seed={3}
      />
    </svg>
  );
}

/**
 * The pens a teacher reviews with: pick a note, a rest or an accidental and write it on any
 * staff, in the colour chosen here. Choosing Select (or pressing Esc) puts the pen down.
 *
 * It floats at the foot of the score and can be dragged out of the way, like the
 * quick-actions panel it works beside.
 */
export function ReviewDock({
  tool,
  onToolChange,
  penColor,
  onPenColorChange,
  changedCount = null,
  showChanges = false,
  onShowChangesChange,
}: ReviewDockProps): React.JSX.Element {
  const { t } = useTranslation();
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number; base: { x: number; y: number } } | null>(
    null,
  );

  const glyphLabel: Record<InkGlyph, string> = {
    whole: t.whole,
    half: t.half,
    quarter: t.quarter,
    eighth: t.eighth,
    sixteenth: t.sixteenth,
    'rest-whole': t.reviewRestWhole,
    'rest-half': t.reviewRestHalf,
    'rest-quarter': t.reviewRestQuarter,
    'rest-eighth': t.reviewRestEighth,
    'rest-sixteenth': t.reviewRestSixteenth,
    sharp: t.reviewSharp,
    flat: t.reviewFlat,
    natural: t.reviewNatural,
  };

  const pick = (next: ReviewTool) => {
    trackEditorAction(`review_tool:${next}`, 'review_dock');
    onToolChange(tool === next ? 'select' : next);
  };

  const toolButton = (glyph: InkGlyph) => {
    const active = tool === glyph;
    return (
      <Tooltip key={glyph} title={glyphLabel[glyph]} arrow>
        <IconButton
          size="small"
          aria-label={glyphLabel[glyph]}
          aria-pressed={active}
          onClick={() => pick(glyph)}
          sx={dockButtonSx(active)}
        >
          <GlyphIcon glyph={glyph} color={active ? penColor : '#334155'} />
        </IconButton>
      </Tooltip>
    );
  };

  const group = (label: string, glyphs: InkGlyph[]) => (
    <Box role="group" aria-label={label} sx={{ display: 'flex', gap: 0.25 }}>
      {glyphs.map(toolButton)}
    </Box>
  );

  const separator = (
    <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5, opacity: 0.5 }} />
  );

  return (
    <Box
      // Spans the window so the dock centres at its own width, rather than at the half the
      // window left of a `left: 50%` would leave it; only the dock itself takes clicks.
      sx={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 20,
        zIndex: 1200,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        transform: `translate(${offset.x}px, ${offset.y}px)`,
      }}
    >
      <Paper
        role="toolbar"
        aria-label={t.reviewLabel}
        data-analytics-context="review_dock"
        elevation={6}
        onMouseDown={(e) => e.preventDefault()}
        sx={{
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 0.25,
          px: 1,
          py: 0.5,
          borderRadius: '12px',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box
          role="button"
          tabIndex={0}
          aria-label={t.quickActionsDrag}
          onPointerDown={(e) => {
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, base: offset };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            setOffset({ x: d.base.x + e.clientX - d.x, y: d.base.y + e.clientY - d.y });
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onDoubleClick={() => setOffset({ x: 0, y: 0 })}
          sx={{ display: 'flex', color: 'text.disabled', cursor: 'grab', touchAction: 'none' }}
        >
          <DragIndicator sx={{ fontSize: 16 }} />
        </Box>
        <Typography variant="caption" sx={{ fontWeight: 800, px: 0.75, color: 'text.secondary' }}>
          {t.reviewLabel}
        </Typography>

        {changedCount !== null && onShowChangesChange && (
          <>
            <Tooltip title={t.reviewShowChanges} arrow>
              <Box
                component="button"
                type="button"
                aria-pressed={showChanges}
                disabled={changedCount === 0}
                onClick={() => {
                  trackEditorAction('review_show_changes', 'review_dock');
                  onShowChangesChange(!showChanges);
                }}
                sx={{
                  ...dockButtonSx(showChanges && changedCount > 0),
                  width: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  px: 1,
                  border: 'none',
                  cursor: changedCount === 0 ? 'default' : 'pointer',
                  font: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                }}
              >
                <CompareArrows sx={{ fontSize: 17 }} />
                {changedCount === 0
                  ? t.reviewNoChanges
                  : changedCount === 1
                    ? t.reviewChangedOneBar
                    : t.reviewChangedBars.replace('{count}', String(changedCount))}
              </Box>
            </Tooltip>
            {separator}
          </>
        )}
        <Tooltip title={t.reviewSelectTool} arrow>
          <IconButton
            size="small"
            aria-label={t.reviewSelectTool}
            aria-pressed={tool === 'select'}
            onClick={() => onToolChange('select')}
            sx={dockButtonSx(tool === 'select')}
          >
            <NearMeOutlined sx={{ fontSize: 18, transform: 'scaleX(-1)' }} />
          </IconButton>
        </Tooltip>
        <Tooltip title={t.reviewTextTool} arrow>
          <IconButton
            size="small"
            aria-label={t.reviewTextTool}
            aria-pressed={tool === 'text'}
            onClick={() => pick('text')}
            sx={dockButtonSx(tool === 'text')}
          >
            <TextFields sx={{ fontSize: 19, color: tool === 'text' ? penColor : undefined }} />
          </IconButton>
        </Tooltip>
        {separator}
        {group(t.reviewNotes, INK_NOTE_GLYPHS)}
        {separator}
        {group(t.reviewRests, INK_REST_GLYPHS)}
        {separator}
        {group(t.reviewAccidentals, INK_ACCIDENTAL_GLYPHS)}
        {separator}
        <Box
          role="radiogroup"
          aria-label={t.reviewColor}
          sx={{ display: 'flex', gap: 0.5, px: 0.5 }}
        >
          {REVIEW_COLORS.map((color) => {
            const active = color === penColor;
            return (
              <Box
                key={color}
                component="button"
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${t.reviewColor} ${color}`}
                onClick={() => onPenColorChange(color)}
                sx={{
                  width: 20,
                  height: 20,
                  p: 0,
                  borderRadius: '50%',
                  cursor: 'pointer',
                  bgcolor: color,
                  border: '2px solid',
                  borderColor: active ? 'text.primary' : 'background.paper',
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.15)',
                }}
              />
            );
          })}
        </Box>
        {tool !== 'select' && (
          <Typography
            variant="caption"
            role="status"
            sx={{ width: '100%', textAlign: 'center', color: 'text.secondary', pb: 0.25 }}
          >
            {tool === 'text' ? t.reviewTextHint : t.reviewPenHint}
          </Typography>
        )}
      </Paper>
    </Box>
  );
}

function dockButtonSx(active: boolean): Record<string, unknown> {
  return {
    width: 32,
    height: 32,
    borderRadius: '8px',
    color: active ? 'primary.main' : 'text.secondary',
    bgcolor: active ? 'rgba(51, 168, 84, 0.12)' : 'transparent',
    '&:hover': { bgcolor: active ? 'rgba(51, 168, 84, 0.18)' : 'action.hover' },
  };
}
