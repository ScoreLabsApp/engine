import {
  Box,
  ButtonBase,
  FormControlLabel,
  Switch,
  Theme,
  Tooltip,
  Typography,
} from '@mui/material';
import React from 'react';

import { KitPiece, NoteheadShape, isDrumKit } from '../../../models/types';
import { PaletteSectionLabel } from './PaletteButtons';
import { PALETTE_SUBTLE_BG } from './ToolbarStyles';

interface DrumKitSectionProps {
  /** The drums of the part the cursor is on, in kit order. */
  pieces: KitPiece[];
  /** Enters a drum at the cursor; `addToChord` (⇧-click) adds it to the beat just entered. */
  onEnter: (piece: KitPiece, addToChord: boolean) => void;
  t: Record<string, string>;
  layout: 'column' | 'row';
  /** Whether the score prints a drum key under its title, and the switch for it. */
  drumKeyOn?: boolean;
  onToggleDrumKey?: () => void;
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

/** The head a drum is written with, as a glyph small enough for a button. */
function headGlyph(piece: KitPiece): string {
  const head =
    piece.notehead === NoteheadShape.Cross
      ? '×'
      : piece.notehead === NoteheadShape.Diamond
        ? '◇'
        : piece.notehead === NoteheadShape.CircleX
          ? '⊗'
          : piece.notehead === NoteheadShape.Slashed
            ? 'ø'
            : '●';
  return piece.articulation ? `${head}°` : head;
}

/** The drum's name in the viewer's language, falling back to its General MIDI number. */
function drumName(piece: KitPiece, t: Record<string, string>, inKit: boolean): string {
  // On a suspended cymbal the bell is just the bell; "ride bell" belongs to a kit.
  if (!inKit && piece.unpitched === 53 && t.drumBell) return t.drumBell;
  return t[`drum${piece.unpitched}`] || `#${piece.unpitched}`;
}

/**
 * The drums of the part under the cursor, as buttons — so a composer enters a hi-hat by naming
 * it rather than by knowing that it lives in the space above the staff with a cross for a head.
 *
 * The core of a kit — the seven drums with a letter — comes first, top of the kit first, the way
 * it is drawn on the staff. Everything else (the open hi-hat, the ride bell, the cross-stick,
 * the extra toms and the pedal) follows under "More", and is also reached from the core with ↑/↓.
 */
export const DrumKitSection: React.FC<DrumKitSectionProps> = ({
  pieces,
  onEnter,
  t,
  layout,
  drumKeyOn,
  onToggleDrumKey,
}) => {
  const kit = isDrumKit(pieces);
  const byStaff = [...pieces].reverse(); // top of the staff first
  const core = kit ? byStaff.filter((p) => p.key) : byStaff;
  const more = kit ? byStaff.filter((p) => !p.key) : [];
  const shiftKey = IS_MAC ? '⇧' : 'Shift';

  const cell = (piece: KitPiece, compact: boolean) => {
    const name = drumName(piece, t, kit);
    const title = piece.key
      ? `${name} (${piece.key.toUpperCase()}) · ${shiftKey}+click: add to the beat`
      : `${name} · ${shiftKey}+click: add to the beat`;

    return (
      <Tooltip key={piece.unpitched} title={title} placement="top" disableInteractive>
        <ButtonBase
          data-drum={piece.unpitched}
          data-analytics-label={`drum:${piece.unpitched}`}
          data-analytics-repeatable="true"
          aria-label={piece.key ? `${name}, ${piece.key.toUpperCase()}` : name}
          // Keep the cursor in the score: a button taking focus would swallow the next letter.
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => onEnter(piece, e.shiftKey)}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: 0.75,
            height: compact ? 28 : 34,
            px: 1,
            width: '100%',
            minWidth: 0,
            bgcolor: 'background.paper',
            color: 'text.primary',
            fontSize: compact ? '0.7rem' : '0.75rem',
            fontWeight: 600,
            textAlign: 'left',
            '&:hover': { bgcolor: 'action.hover' },
            '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
          }}
        >
          <Box
            component="span"
            aria-hidden
            sx={{ width: 14, flex: '0 0 auto', textAlign: 'center', fontSize: '0.85rem' }}
          >
            {headGlyph(piece)}
          </Box>
          <Box
            component="span"
            sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {name}
          </Box>
          {piece.key && (
            <Box
              component="span"
              aria-hidden
              sx={{
                flex: '0 0 auto',
                px: 0.5,
                lineHeight: 1.5,
                fontSize: '0.62rem',
                fontWeight: 700,
                color: 'text.secondary',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: '4px',
              }}
            >
              {piece.key.toUpperCase()}
            </Box>
          )}
        </ButtonBase>
      </Tooltip>
    );
  };

  const grid = (items: KitPiece[], columns: number, compact: boolean) => (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gap: '1px',
        p: '1px',
        bgcolor: (theme: Theme) => (theme.palette.mode === 'dark' ? 'divider' : '#e2e8ef'),
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      {items.map((p) => cell(p, compact))}
    </Box>
  );

  if (layout === 'row') {
    return (
      <Box
        role="group"
        aria-label={t.drumKit || 'Drum kit'}
        data-analytics-context="palette:drums"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 0.25,
          p: 0.25,
          my: 0.75,
          width: '100%',
          borderRadius: '8px',
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: (theme: Theme) =>
            theme.palette.mode === 'dark' ? 'background.default' : PALETTE_SUBTLE_BG,
        }}
      >
        {[...core, ...more].map((p) => (
          <Box key={p.unpitched} sx={{ width: 116, flex: '0 0 auto' }}>
            {cell(p, true)}
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <Box sx={{ mb: 2 }} data-testid="drum-kit-section" data-analytics-context="palette:drums">
      <PaletteSectionLabel>{t.drumKit || 'Drum kit'}</PaletteSectionLabel>
      {grid(core, core.length > 2 ? 2 : core.length, false)}
      {more.length > 0 && (
        <>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', mt: 1, mb: 0.5, px: 0.25, fontSize: '0.65rem' }}
          >
            {t.drumMore || 'More'}
          </Typography>
          {grid(more, 2, true)}
        </>
      )}
      {kit && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 0.75, px: 0.25, fontSize: '0.65rem', lineHeight: 1.4 }}
        >
          {t.drumKitHint}
        </Typography>
      )}
      {kit && onToggleDrumKey && (
        <FormControlLabel
          sx={{ mt: 0.75, ml: 0, '& .MuiFormControlLabel-label': { fontSize: '0.72rem' } }}
          control={
            <Switch
              size="small"
              checked={!!drumKeyOn}
              onChange={onToggleDrumKey}
              data-analytics-label="drumKeyToggle"
              inputProps={{ 'aria-label': t.drumKeyToggle || 'Print drum key' }}
            />
          }
          label={t.drumKeyToggle || 'Print drum key'}
        />
      )}
    </Box>
  );
};
