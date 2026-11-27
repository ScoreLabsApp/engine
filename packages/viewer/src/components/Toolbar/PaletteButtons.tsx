import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { Star } from '@mui/icons-material';
import {
  Badge,
  Box,
  Button,
  IconButton,
  Switch,
  SxProps,
  Theme,
  ToggleButton,
  Tooltip,
  Typography,
} from '@mui/material';
import React from 'react';

import { memoByContent } from '../../utils/memoProps';
import { HeroIcon } from './ToolbarIcons';
import {
  COMMON_BUTTON_HOVER_BG,
  engravedButtonStyle,
  engravedIconButtonProps,
  toggleButtonStyle,
  topIconButtonProps,
} from './ToolbarStyles';

// ─── PremiumBadge ─────────────────────────────────────────────────────────────

export const PremiumBadge = ({
  children,
  invisible = false,
  inset = false,
}: {
  children: React.ReactNode;
  invisible?: boolean;
  /**
   * Keep the star inside the corner. MUI centres a badge on the corner, which
   * in a palette grid puts half of it over the gutter — clipped by the grid's
   * rounded border on the outer cells.
   */
  inset?: boolean;
}) => (
  <Badge
    overlap="rectangular"
    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
    invisible={invisible}
    sx={{
      width: '100%',
      height: '100%',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      '& .MuiBadge-badge': inset
        ? { top: 3, right: 3, bottom: 'auto', padding: 0, transform: 'none', minWidth: 0 }
        : { bottom: 2, right: 2, padding: 0 },
    }}
    badgeContent={
      <Box
        sx={{
          bgcolor: '#f59e0b',
          borderRadius: '50%',
          width: 12,
          height: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1.5px solid #fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }}
      >
        <Star sx={{ fontSize: 7, color: '#fff' }} />
      </Box>
    }
  >
    {children}
  </Badge>
);

// ─── PaletteButtonProps ───────────────────────────────────────────────────────

export interface PaletteButtonProps<T = string | number | boolean | null> {
  value?: T;
  selected?: boolean;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  onChange?: (event: React.MouseEvent<HTMLElement>, value: T) => void;
  title?: string;
  icon?: React.ReactNode;
  label?: React.ReactNode;
  shortcut?: string;
  sx?: SxProps<Theme>;
  variant?: 'engraved' | 'standard';
  disabled?: boolean;
  color?: 'primary' | 'secondary' | 'error' | 'warning' | 'info' | 'success' | 'inherit';
  size?: 'small' | 'medium' | 'large';
  fullWidth?: boolean;
  isPremium?: boolean;
  /** Draw the premium star inside the button's corner — see `PremiumBadge`. */
  badgeInset?: boolean;
  /** Stable, language-independent identifier for analytics. */
  analyticsLabel?: string;
}

// ─── PaletteToggleButton ──────────────────────────────────────────────────────

const PaletteToggleButtonImpl = <T extends string | number | boolean | null>({
  value,
  selected,
  onChange,
  onClick,
  title,
  icon,
  label,
  shortcut,
  variant = 'standard',
  disabled = false,
  sx = {},
  isPremium = false,
  badgeInset = false,
  analyticsLabel,
}: PaletteButtonProps<T>) => {
  const baseStyle = variant === 'engraved' ? engravedButtonStyle : toggleButtonStyle;
  const resolvedAnalyticsLabel =
    analyticsLabel ||
    (value !== undefined && value !== null && value !== '' ? String(value) : undefined);
  const button = (
    <ToggleButton
      value={(value as string | number | boolean | null) ?? ''}
      selected={selected}
      onChange={onChange as (event: React.MouseEvent<HTMLElement>, value: unknown) => void}
      onClick={onClick}
      disabled={disabled}
      size="small"
      aria-label={title || undefined}
      data-analytics-label={resolvedAnalyticsLabel}
      sx={{
        ...baseStyle,
        ...(sx as object),
      }}
    >
      {icon || label}
    </ToggleButton>
  );

  const buttonWithBadge = (
    <PremiumBadge invisible={!isPremium} inset={badgeInset}>
      {button}
    </PremiumBadge>
  );

  if (title || shortcut) {
    return (
      <Tooltip title={shortcut ? `${title} (${shortcut})` : title || ''}>
        <Box
          sx={{
            width: '100%',
            height: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {buttonWithBadge}
        </Box>
      </Tooltip>
    );
  }
  return buttonWithBadge;
};

/**
 * Skips re-rendering while nothing it shows has changed: the palette rebuilds every button's
 * props on each keystroke, and these MUI buttons (tooltip, badge, styled toggle) were most of
 * what a keystroke spent outside the score itself.
 */
export const PaletteToggleButton = memoByContent(
  PaletteToggleButtonImpl,
) as typeof PaletteToggleButtonImpl;

// ─── PaletteIconButton ────────────────────────────────────────────────────────

export const PaletteIconButton = <T extends string | number | boolean | null>({
  onClick,
  title,
  shortcut,
  icon,
  variant = 'standard',
  disabled = false,
  sx = {},
  isPremium = false,
  analyticsLabel,
}: PaletteButtonProps<T>) => {
  const baseStyle = variant === 'engraved' ? engravedIconButtonProps.sx : topIconButtonProps.sx;
  const button = (
    <IconButton
      onClick={onClick}
      disabled={disabled}
      size="small"
      aria-label={title || undefined}
      data-analytics-label={analyticsLabel}
      sx={{
        ...(baseStyle as object),
        ...(sx as object),
      }}
    >
      {icon}
    </IconButton>
  );

  const buttonWithBadge = <PremiumBadge invisible={!isPremium}>{button}</PremiumBadge>;

  if (title || shortcut) {
    return (
      <Tooltip title={shortcut ? `${title} (${shortcut})` : title || ''}>
        <Box
          sx={{
            width: '100%',
            height: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {buttonWithBadge}
        </Box>
      </Tooltip>
    );
  }
  return buttonWithBadge;
};

// ─── PaletteActionButton ──────────────────────────────────────────────────────

export const PaletteActionButton = <T extends string | number | boolean | null>({
  onClick,
  title,
  label,
  icon,
  disabled = false,
  fullWidth = false,
  sx = {},
  isPremium = false,
  analyticsLabel,
}: PaletteButtonProps<T>) => {
  const button = (
    <Button
      variant="outlined"
      size="small"
      onClick={(e) => onClick?.(e)}
      disabled={disabled}
      fullWidth={fullWidth}
      startIcon={icon}
      aria-label={title || undefined}
      data-analytics-label={analyticsLabel}
      sx={{
        textTransform: 'none',
        fontSize: '0.7rem',
        py: 0.5,
        px: 1,
        fontWeight: 500,
        color: 'text.secondary',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '4px',
        bgcolor: 'background.paper',
        '&:hover': {
          bgcolor: 'rgba(0,0,0,0.02)',
          borderColor: 'rgba(0,0,0,0.12)',
          color: 'text.primary',
        },
        ...(sx as object),
      }}
    >
      {label}
    </Button>
  );

  return (
    <Tooltip title={title || ''}>
      <Box
        sx={{ width: fullWidth ? '100%' : 'auto', display: fullWidth ? 'block' : 'inline-block' }}
      >
        <PremiumBadge invisible={!isPremium}>{button}</PremiumBadge>
      </Box>
    </Tooltip>
  );
};

// ─── PaletteMenuRow ───────────────────────────────────────────────────────────
// Premium "action row" for the vertical sidebar panel. Each item has a
// tinted icon container, label, optional description, and chevron affordance.

export type PaletteMenuRowAccent = 'green' | 'blue' | 'amber' | 'slate';

const MENU_ROW_ACCENT_COLORS: Record<
  PaletteMenuRowAccent,
  { bg: string; color: string; hoverBg: string }
> = {
  green: {
    bg: 'rgba(51,168,84,0.10)',
    hoverBg: 'rgba(51,168,84,0.07)',
    color: '#2d9248',
  },
  blue: {
    bg: 'rgba(59,130,246,0.10)',
    hoverBg: 'rgba(59,130,246,0.07)',
    color: '#2563eb',
  },
  amber: {
    bg: 'rgba(245,158,11,0.10)',
    hoverBg: 'rgba(245,158,11,0.07)',
    color: '#b45309',
  },
  slate: {
    bg: 'rgba(100,116,139,0.08)',
    hoverBg: 'rgba(100,116,139,0.05)',
    color: '#475569',
  },
};

export interface PaletteMenuRowProps {
  label: string;
  description?: string;
  icon: React.ReactNode;
  onClick?: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  accent?: PaletteMenuRowAccent;
  isPremium?: boolean;
  /** If true, the icon container and border use the active/selected tint */
  selected?: boolean;
  /** If true, shows a downward arrow indicating a dropdown menu */
  hasDropdown?: boolean;
  /** If true, renders a Switch toggle on the right */
  isToggle?: boolean;
  /** Stable, language-independent identifier for analytics. */
  analyticsLabel?: string;
}

export const PaletteMenuRow: React.FC<PaletteMenuRowProps> = ({
  label,
  description,
  icon,
  onClick,
  accent = 'slate',
  selected = false,
  hasDropdown = false,
  isPremium = false,
  isToggle = false,
  analyticsLabel,
}) => {
  const { bg, color, hoverBg } = MENU_ROW_ACCENT_COLORS[accent];

  return (
    <Box
      component="button"
      onClick={onClick}
      data-analytics-label={analyticsLabel}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        width: '100%',
        px: 1.25,
        py: 0.875,
        border: '1px solid',
        borderColor: selected ? 'primary.main' : 'divider',
        borderRadius: '8px',
        // A toggle's switch already says it is on; the green border is enough
        // to tie the row to it without also flooding the row green.
        bgcolor: selected && !isToggle ? 'rgba(46, 147, 74, 0.08)' : 'background.paper',
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'all 0.18s ease',
        outline: 'none',
        fontFamily: 'inherit',
        '&:hover': {
          borderColor: selected ? 'primary.main' : 'rgba(0,0,0,0.2)',
          bgcolor: COMMON_BUTTON_HOVER_BG,
        },
        '&:active': {
          opacity: 0.82,
        },
        '&:focus-visible': {
          outline: `2px solid ${color}`,
          outlineOffset: '1px',
        },
      }}
    >
      {/* Icon */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          color: selected ? 'primary.main' : 'text.secondary',
          fontSize: 18,
          px: 0.5,
        }}
      >
        <PremiumBadge invisible={!isPremium}>{icon}</PremiumBadge>
      </Box>

      {/* Label + description */}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          component="span"
          sx={{
            display: 'block',
            fontSize: '0.75rem',
            fontWeight: 500,
            lineHeight: 1.25,
            color: 'text.primary',
            // Wraps rather than truncating: the row grows so the whole text can be read.
            overflowWrap: 'anywhere',
          }}
        >
          {label}
        </Typography>
        {description && (
          <Typography
            component="span"
            sx={{
              display: 'block',
              fontSize: '0.65rem',
              fontWeight: 400,
              color: 'text.secondary',
              lineHeight: 1.25,
              mt: 0.25,
              overflowWrap: 'anywhere',
            }}
          >
            {description}
          </Typography>
        )}
      </Box>

      {/* Affordance */}
      {isToggle ? (
        <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>
          <Switch size="small" checked={selected} sx={{ pointerEvents: 'none' }} />
        </Box>
      ) : hasDropdown ? (
        <Box
          sx={{
            flexShrink: 0,
            opacity: 0.35,
            color: 'text.secondary',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <HeroIcon icon={ChevronDownIcon} sx={{ fontSize: 14 }} />
        </Box>
      ) : null}
    </Box>
  );
};

// ─── PaletteSectionLabel ──────────────────────────────────────────────────────
// Compact uppercase section heading for grouping palette items.

export const PaletteSectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Typography
    variant="caption"
    sx={{
      display: 'block',
      fontSize: '0.65rem',
      fontWeight: 700,
      letterSpacing: '0.06em',
      lineHeight: 1.4,
      textTransform: 'uppercase',
      color: 'text.secondary',
      px: 0.25,
      mb: 0.75,
    }}
  >
    {children}
  </Typography>
);
