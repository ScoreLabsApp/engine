import { SxProps, Theme } from '@mui/material';

export const BUTTON_HEIGHT = 30;
export const BUTTON_MIN_WIDTH = 30;

export const toggleButtonStyle: SxProps<Theme> = {
  minInlineSize: BUTTON_MIN_WIDTH,
  minBlockSize: BUTTON_HEIGHT,
  padding: '4px 8px',
  borderRadius: '4px',
  border: '1px solid',
  borderColor: 'divider',
  color: 'text.secondary',
  bgcolor: 'background.paper',
  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
  textTransform: 'none',
  fontSize: '0.75rem',
  fontWeight: 500,
  '@media (pointer: coarse)': {
    minInlineSize: 38,
    minBlockSize: 38,
    padding: '6px 10px',
  },
  '&:hover': {
    bgcolor: 'action.hover',
    borderColor: 'divider',
    color: 'text.primary',
    transform: 'translateY(-1px)',
    boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
  },
  '&.Mui-selected': {
    bgcolor: 'rgba(51, 168, 84, 0.08)',
    color: 'primary.main',
    borderColor: 'rgba(51, 168, 84, 0.3)',
    fontWeight: 600,
    boxShadow: 'inset 0 1px 2px rgba(51, 168, 84, 0.1)',
    '&:hover': {
      bgcolor: 'rgba(51, 168, 84, 0.12)',
      borderColor: 'rgba(51, 168, 84, 0.4)',
    },
  },
  '&.Mui-disabled': {
    opacity: 0.5,
    border: '1px solid',
    borderColor: 'divider',
  },
};

export const engravedButtonStyle: SxProps<Theme> = {
  ...toggleButtonStyle,
  border: 'none',
  bgcolor: 'transparent',
  boxShadow: 'none',
  color: 'text.secondary',
  '&:hover': {
    bgcolor: 'action.hover',
    transform: 'none',
    boxShadow: 'none',
    color: 'text.primary',
  },
  '&.Mui-selected': {
    bgcolor: 'action.selected',
    color: 'primary.main',
    boxShadow: 'inset 0 1.5px 3px rgba(0,0,0,0.12), 0 0.5px 1px rgba(0,0,0,0.05)',
    border: 'none',
    fontWeight: 600,
    '&:hover': {
      bgcolor: 'action.focus',
      border: 'none',
    },
  },
};

export const topIconButtonProps = {
  size: 'small' as const,
  sx: {
    minInlineSize: BUTTON_HEIGHT,
    minBlockSize: BUTTON_HEIGHT,
    color: 'text.secondary',
    borderRadius: '4px',
    border: '1px solid',
    borderColor: 'divider',
    bgcolor: 'background.paper',
    transition: 'all 0.15s ease',
    '@media (pointer: coarse)': {
      minInlineSize: 38,
      minBlockSize: 38,
    },
    '&:hover': {
      bgcolor: 'action.hover',
      borderColor: 'divider',
      color: 'text.primary',
    },
  } as SxProps<Theme>,
};

export const engravedIconButtonProps = {
  ...topIconButtonProps,
  sx: {
    ...(topIconButtonProps.sx as object),
    border: 'none',
    bgcolor: 'transparent',
    '&:hover': {
      bgcolor: 'action.hover',
      color: 'text.primary',
    },
  } as SxProps<Theme>,
};

// ─── Shared Global Dropdown & Button Styles ───────────────────────────────────

export const COMMON_BUTTON_HOVER_BG = 'action.hover';

export const DROPDOWN_MENU_PAPER_PROPS = {
  sx: {
    mt: 1,
    boxShadow: (theme: Theme) =>
      theme.palette.mode === 'dark'
        ? '0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.08)'
        : '0 4px 20px rgba(0,0,0,0.15)',
    borderRadius: '8px',
    minWidth: '220px',
    padding: 1,
  },
};

export const DROPDOWN_MENU_ITEM_SX: SxProps<Theme> = {
  py: 1.2,
  px: 2,
  gap: 1.5,
  borderRadius: '6px',
  color: 'text.secondary',
  '&:hover': {
    bgcolor: 'action.hover',
    color: 'text.primary',
  },
  '&.Mui-selected': {
    bgcolor: (theme) =>
      theme.palette.mode === 'dark' ? 'rgba(51, 168, 84, 0.2)' : 'rgba(46, 147, 74, 0.08)',
    color: 'primary.main',
  },
};

// ─── Palette cells ────────────────────────────────────────────────────────────
// One look for a palette button in both orientations: the desktop grid and the
// phone strip used to disagree on what "selected" looked like.

/** Glyph ink. `text.secondary` read as disabled at palette sizes. */
export const PALETTE_INK = '#334155';
/** What a disabled cell's glyph fades to — on white, never on a grey cell. */
export const PALETTE_INK_DISABLED = 'rgba(51, 65, 85, 0.3)';
/** The selection ring — opaque, so it reads the same over white, grey or green. */
export const PALETTE_RING = '#3a9d56';
/** The hairline between and around grid cells. */
export const PALETTE_GUTTER = '#e2e8ef';
/** The fill for grid padding and the rail: a step off white, so it reads as not-a-button. */
export const PALETTE_SUBTLE_BG = '#f8fafc';

export const paletteCellStateSx: SxProps<Theme> = {
  color: (theme) => (theme.palette.mode === 'dark' ? '#f1f5f9' : PALETTE_INK),
  '&:hover': {
    bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : '#f1f5f9'),
    color: (theme) => (theme.palette.mode === 'dark' ? '#ffffff' : PALETTE_INK),
  },
  // Opaque tints: a grid cell sits on the grey gutter colour, and a
  // translucent green over it came out a muddy grey-green.
  //
  // The ring is an overlay rather than an inset shadow. Inside a grid it has to
  // cover the grey hairline around the cell and follow the grid's rounded
  // corners — an inset shadow sat inside that hairline, so it looked doubled
  // on inner edges and was clipped square-into-round at the grid's corners.
  // A cell places it with `--ring-inset` and `--ring-radius`; the defaults suit
  // a free-standing rounded button.
  '--ring-inset': '0px',
  '--ring-radius': '6px',
  '&.Mui-selected': {
    bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(51, 168, 84, 0.2)' : '#e8f6ec'),
    color: (theme) => (theme.palette.mode === 'dark' ? '#4ade80' : 'primary.main'),
    boxShadow: 'none',
    border: 'none',
    fontWeight: 700,
    '&:hover': {
      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(51, 168, 84, 0.28)' : '#dcf1e2'),
    },
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 'var(--ring-inset)',
      border: '1.5px solid',
      borderColor: PALETTE_RING,
      borderRadius: 'var(--ring-radius)',
      pointerEvents: 'none',
      zIndex: 1,
    },
  },
  // Fade the glyph, not the cell: a translucent cell lets the grid's grey
  // gutter show through and the whole group turns into a grey slab.
  '&.Mui-disabled': {
    opacity: 1,
    border: 'none',
    bgcolor: 'background.paper',
    color: (theme) =>
      theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.25)' : PALETTE_INK_DISABLED,
  },
};
