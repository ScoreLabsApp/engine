import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  BookOpenIcon,
  CheckIcon,
  EyeSlashIcon,
  StarIcon,
} from '@heroicons/react/24/outline';
import { StarIcon as StarSolidIcon } from '@heroicons/react/24/solid';
import { Box, Button, ButtonBase, Theme, Tooltip, Typography } from '@mui/material';
import React from 'react';

import { type ShortcutProfile } from '../../contexts/ShortcutsContext';
import { trackEditorAction, trackViewerEvent } from '../../services/analytics';
import { NoteInputToolbarProps } from './NoteInputToolbarProps';
import { PaletteMenuRow, PaletteSectionLabel, PaletteToggleButton } from './PaletteButtons';
import { PALETTE_SUBMENUS } from './PaletteConfig';
import { HeroIcon } from './ToolbarIcons';
import {
  PALETTE_GUTTER,
  PALETTE_SUBTLE_BG,
  engravedButtonStyle,
  paletteCellStateSx,
} from './ToolbarStyles';
import { ViewModeSelect } from './ViewModeSelect';
import { ResolvedPaletteItem, resolveSubmenuItems } from './paletteResolver';

/**
 * The one palette renderer.
 *
 * `column` is the desktop sidebar (labelled sections of button grids), `row` is
 * the phone strip (groups separated by dividers). Both read the same submenu
 * config through the same resolver, so a button cannot exist in one and not the
 * other — which is exactly how the two palettes used to drift apart.
 */
export interface PalettePanelProps {
  /** Key into `paletteSubmenus`, e.g. 'note', 'expression', 'engraving'. */
  tab: string;
  layout: 'column' | 'row';
  props: NoteInputToolbarProps & Record<string, unknown>;
  /**
   * Translations. The toolbar gets these from `useTranslation()`, not from its
   * own props, so they have to be handed down rather than read off `props.t`.
   */
  t: Record<string, string>;
  advancedPalette?: boolean;
  /**
   * Switches the palette to its full tier. When given, the Basic palette ends
   * with a prompt for it, so a button that is hidden reads as one that can be
   * found rather than one that does not exist.
   */
  onShowAll?: () => void;
  isPremium?: boolean;
  isFeaturePremium?: (id: string) => boolean;
  /**
   * Runs a Premium-only item's action, or shows the upgrade prompt instead. A
   * locked item that only wore a badge could still be clicked.
   */
  onPremiumAction?: (action: () => void, feature: string) => void;
  /** IDs of palette buttons the user chose to hide (persisted in localStorage). */
  hiddenItemIds?: ReadonlySet<string>;
  /** Ordered IDs of palette buttons the user pinned to Favorites (persisted in localStorage). */
  pinnedItemIds?: readonly string[];
  /** Active shortcut profile so button tooltips reflect the chosen preset (e.g. MuseScore). */
  activeProfile?: ShortcutProfile;
  /** Inline customize mode: show every item and let clicks toggle visibility. */
  isCustomizing?: boolean;
  /** Toggle inline customize mode on or off. */
  onToggleCustomize?: () => void;
  /** Toggle visibility of a single palette item by ID. */
  onToggleHideItem?: (id: string) => void;
  /** Toggle whether a single palette item is pinned to Favorites. */
  onTogglePinItem?: (id: string) => void;
  /** Restore the given hidden item IDs (typically all hidden items in this tab). */
  onResetHidden?: (ids: string[]) => void;
}

/** The grid's outer corner radius, px. */
const GRID_RADIUS = 8;

/**
 * The grid draws its hairlines as gutter showing between cells — 1px gaps, and
 * 1px of padding for the outer edge — rather than as a border with the cells
 * clipped inside it. Nothing is clipped, so a selected cell's ring can lie over
 * the hairline around it and round off with the grid's own corners.
 */
const gridSx = {
  display: 'grid',
  gap: '1px',
  p: '1px',
  bgcolor: (theme: Theme) => (theme.palette.mode === 'dark' ? 'divider' : PALETTE_GUTTER),
  borderRadius: `${GRID_RADIUS}px`,
};

const cellSx = {
  ...(paletteCellStateSx as object),
  width: '100%',
  height: 34,
  borderRadius: 0,
  bgcolor: 'background.paper',
  // The ring covers the hairline on every side of the cell.
  '--ring-inset': '-1px',
};

/**
 * Which of a grid cell's corners are the grid's own corners, as border-radius
 * values for the cell (inside the 1px outer hairline) and for its selection
 * ring (which lies over that hairline, so it takes the grid's full radius).
 */
function cornerRadii(
  index: number,
  count: number,
  columns: number,
): { cell: string; ring: string } {
  const rows = Math.ceil(count / columns);
  const row = Math.floor(index / columns);
  const col = index % columns;
  const lastRow = row === rows - 1;
  const corners = [
    index === 0, // top left
    row === 0 && col === columns - 1, // top right
    // Bottom right: the last cell, when it ends its row. A short last row
    // leaves that corner to the filler after it.
    index === count - 1 && col === columns - 1,
    lastRow && col === 0, // bottom left
  ];
  const toRadius = (r: number) => corners.map((c) => (c ? `${r}px` : '0')).join(' ');
  return { cell: toRadius(GRID_RADIUS - 1), ring: toRadius(GRID_RADIUS) };
}

/** Colour swatches read as colour, not as a labelled button. */
const ColorSwatches: React.FC<{
  items: ResolvedPaletteItem[];
  premiumDot: (id: string) => boolean;
  size: number;
  tab: string;
  isCustomizing?: boolean;
  hiddenItemIds?: ReadonlySet<string>;
  onToggleHideItem?: (id: string) => void;
  hideLabel?: string;
  showLabel?: string;
}> = ({
  items,
  premiumDot,
  size,
  tab,
  isCustomizing = false,
  hiddenItemIds,
  onToggleHideItem,
  hideLabel = 'Hide',
  showLabel = 'Show',
}) => (
  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
    {items.map((item) => {
      const isHidden = isCustomizing && !!hiddenItemIds?.has(item.id);
      const tooltipTitle = isCustomizing
        ? `${item.title} — ${isHidden ? showLabel : hideLabel}`
        : item.title;

      const handleActivate = (e?: React.MouseEvent<HTMLElement>) => {
        if (isCustomizing) {
          onToggleHideItem?.(item.id);
          trackViewerEvent('palette_button_visibility_toggle', {
            item_id: item.id,
            hidden: !isHidden,
            palette_tab: tab,
          });
          return;
        }
        trackEditorAction(item.id, 'palette', { palette_tab: tab });
        item.action(e);
      };
      return (
        <Tooltip key={item.id} title={tooltipTitle}>
          <Box
            role="button"
            tabIndex={0}
            aria-label={tooltipTitle}
            aria-pressed={isCustomizing ? !isHidden : undefined}
            data-analytics-label={item.id}
            onClick={(e) => handleActivate(e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleActivate();
              }
            }}
            sx={{
              width: size,
              height: size,
              bgcolor: item.value as string,
              borderRadius: '3px',
              cursor: 'pointer',
              position: 'relative',
              opacity: isHidden ? 0.28 : 1,
              border: isHidden
                ? '1.5px dashed rgba(0,0,0,0.45)'
                : item.selected && !isCustomizing
                  ? '2px solid rgba(0,0,0,0.5)'
                  : '1px solid rgba(0,0,0,0.15)',
              transition: 'transform 0.1s ease, opacity 0.15s ease',
              '&:hover': { opacity: isHidden ? 0.55 : 0.85, transform: 'scale(1.12)' },
              '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
            }}
          >
            {!isCustomizing && premiumDot(item.id) && (
              <Box
                sx={{
                  position: 'absolute',
                  top: -1,
                  right: -1,
                  width: 5,
                  height: 5,
                  bgcolor: '#f59e0b',
                  borderRadius: '50%',
                  border: '0.5px solid #fff',
                }}
              />
            )}
          </Box>
        </Tooltip>
      );
    })}
  </Box>
);

interface ShowAllHintProps {
  question: string;
  action: string;
  onClick: () => void;
  layout?: 'column' | 'row';
}

const ShowAllHint: React.FC<ShowAllHintProps> = ({
  question,
  action,
  onClick,
  layout = 'column',
}) => {
  if (layout === 'row') {
    return (
      <Tooltip title={question} arrow placement="bottom">
        <ButtonBase
          onClick={onClick}
          aria-label={`${question} - ${action}`}
          data-analytics-label="palette_show_all"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.75,
            height: 38,
            px: 1.25,
            borderRadius: '8px',
            border: '1px dashed',
            borderColor: 'divider',
            bgcolor: (theme: Theme) =>
              theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
            color: 'primary.main',
            flex: '0 0 auto',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            transition: 'all 0.15s ease-in-out',
            '&:hover': {
              borderColor: 'primary.main',
              bgcolor: 'action.hover',
            },
          }}
        >
          <HeroIcon icon={BookOpenIcon} sx={{ fontSize: 15 }} />
          <Typography
            variant="caption"
            sx={{
              fontSize: '0.72rem',
              fontWeight: 700,
              color: 'inherit',
              whiteSpace: 'nowrap',
              lineHeight: 1,
            }}
          >
            {action}
          </Typography>
        </ButtonBase>
      </Tooltip>
    );
  }

  return (
    <ButtonBase
      onClick={onClick}
      data-analytics-label="palette_show_all"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 0.5,
        width: '100%',
        p: 1.25,
        textAlign: 'left',
        borderRadius: '8px',
        border: '1px dashed',
        borderColor: 'divider',
        bgcolor: (theme: Theme) =>
          theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
        '&:hover': { borderColor: 'primary.main', bgcolor: 'action.hover' },
      }}
    >
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ fontSize: '0.7rem', lineHeight: 1.3 }}
      >
        {question}
      </Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'primary.main' }}>
        <HeroIcon icon={BookOpenIcon} sx={{ fontSize: 15 }} />
        <Typography variant="caption" sx={{ fontSize: '0.72rem', fontWeight: 800 }}>
          {action}
        </Typography>
      </Box>
    </ButtonBase>
  );
};

interface CustomizeBannerProps {
  hint: string;
  doneLabel: string;
  resetLabel: string;
  hiddenCount: number;
  onDone: () => void;
  onReset?: () => void;
  layout?: 'column' | 'row';
}

const CustomizeBanner: React.FC<CustomizeBannerProps> = ({
  hint,
  doneLabel,
  resetLabel,
  hiddenCount,
  onDone,
  onReset,
  layout = 'column',
}) => {
  if (layout === 'row') {
    return (
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 1,
          py: 0.6,
          borderRadius: '8px',
          border: '1px solid',
          borderColor: 'primary.main',
          bgcolor: 'rgba(51, 168, 84, 0.08)',
        }}
      >
        <Typography
          variant="caption"
          sx={{ fontSize: '0.7rem', fontWeight: 600, color: 'text.primary', lineHeight: 1.25 }}
        >
          {hint}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
          {hiddenCount > 0 && onReset && (
            <Button
              size="small"
              variant="text"
              onClick={onReset}
              data-analytics-label="palette_customize_reset"
              startIcon={<HeroIcon icon={ArrowPathIcon} sx={{ fontSize: 13 }} />}
              sx={{
                minWidth: 0,
                px: 0.75,
                py: 0.25,
                fontSize: '0.68rem',
                fontWeight: 600,
                textTransform: 'none',
                color: 'text.secondary',
              }}
            >
              {resetLabel}
            </Button>
          )}
          <Button
            size="small"
            variant="contained"
            disableElevation
            onClick={onDone}
            data-analytics-label="palette_customize_done"
            startIcon={<HeroIcon icon={CheckIcon} sx={{ fontSize: 13 }} />}
            sx={{
              minWidth: 0,
              px: 1,
              py: 0.25,
              fontSize: '0.68rem',
              fontWeight: 700,
              textTransform: 'none',
              borderRadius: '6px',
            }}
          >
            {doneLabel}
          </Button>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 3,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        p: 1,
        borderRadius: '8px',
        border: '1px solid',
        borderColor: 'primary.main',
        bgcolor: (theme: Theme) =>
          theme.palette.mode === 'dark' ? 'rgba(51, 168, 84, 0.14)' : 'rgba(51, 168, 84, 0.08)',
        backdropFilter: 'blur(6px)',
      }}
    >
      <Typography
        variant="caption"
        sx={{ fontSize: '0.7rem', fontWeight: 600, color: 'text.primary', lineHeight: 1.3 }}
      >
        {hint}
      </Typography>
      <Box
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.75 }}
      >
        {hiddenCount > 0 && onReset ? (
          <Button
            size="small"
            variant="text"
            onClick={onReset}
            data-analytics-label="palette_customize_reset"
            startIcon={<HeroIcon icon={ArrowPathIcon} sx={{ fontSize: 13 }} />}
            sx={{
              minWidth: 0,
              px: 0.75,
              py: 0.25,
              fontSize: '0.7rem',
              fontWeight: 600,
              textTransform: 'none',
              color: 'text.secondary',
            }}
          >
            {resetLabel}
          </Button>
        ) : (
          <Box />
        )}
        <Button
          size="small"
          variant="contained"
          disableElevation
          onClick={onDone}
          data-analytics-label="palette_customize_done"
          startIcon={<HeroIcon icon={CheckIcon} sx={{ fontSize: 13 }} />}
          sx={{
            minWidth: 0,
            px: 1.25,
            py: 0.3,
            fontSize: '0.7rem',
            fontWeight: 700,
            textTransform: 'none',
            borderRadius: '6px',
          }}
        >
          {doneLabel}
        </Button>
      </Box>
    </Box>
  );
};

interface CustomizeHintProps {
  label: string;
  hiddenBadge?: string;
  onClick: () => void;
  layout?: 'column' | 'row';
}

const CustomizeHint: React.FC<CustomizeHintProps> = ({
  label,
  hiddenBadge,
  onClick,
  layout = 'column',
}) => {
  if (layout === 'row') {
    return (
      <Tooltip title={hiddenBadge ? `${label} (${hiddenBadge})` : label} arrow placement="bottom">
        <ButtonBase
          onClick={onClick}
          aria-label={hiddenBadge ? `${label} (${hiddenBadge})` : label}
          data-analytics-label="palette_customize_open"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.6,
            height: 38,
            px: 1.1,
            borderRadius: '8px',
            border: '1px solid',
            borderColor: hiddenBadge ? 'primary.main' : 'divider',
            bgcolor: (theme: Theme) =>
              theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
            color: hiddenBadge ? 'primary.main' : 'text.secondary',
            flex: '0 0 auto',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            transition: 'all 0.15s ease-in-out',
            '&:hover': {
              borderColor: 'primary.main',
              color: 'primary.main',
              bgcolor: 'action.hover',
            },
          }}
        >
          <HeroIcon icon={AdjustmentsHorizontalIcon} sx={{ fontSize: 15 }} />
          <Typography
            variant="caption"
            sx={{ fontSize: '0.7rem', fontWeight: 600, color: 'inherit', lineHeight: 1 }}
          >
            {hiddenBadge || label}
          </Typography>
        </ButtonBase>
      </Tooltip>
    );
  }

  return (
    <ButtonBase
      onClick={onClick}
      data-analytics-label="palette_customize_open"
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 0.75,
        width: '100%',
        px: 1.1,
        py: 0.85,
        borderRadius: '8px',
        border: '1px solid',
        borderColor: hiddenBadge ? 'primary.main' : 'divider',
        bgcolor: (theme: Theme) =>
          theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
        color: hiddenBadge ? 'primary.main' : 'text.secondary',
        transition: 'all 0.15s ease-in-out',
        '&:hover': {
          borderColor: 'primary.main',
          color: 'primary.main',
          bgcolor: 'action.hover',
        },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
        <HeroIcon icon={AdjustmentsHorizontalIcon} sx={{ fontSize: 15, flexShrink: 0 }} />
        <Typography
          variant="caption"
          sx={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: 'inherit',
            lineHeight: 1.2,
            textAlign: 'left',
          }}
        >
          {label}
        </Typography>
      </Box>
      {hiddenBadge && (
        <Typography
          variant="caption"
          sx={{
            fontSize: '0.65rem',
            fontWeight: 700,
            px: 0.65,
            py: 0.15,
            borderRadius: '999px',
            bgcolor: 'rgba(51, 168, 84, 0.12)',
            color: 'primary.main',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {hiddenBadge}
        </Typography>
      )}
    </ButtonBase>
  );
};

export const PalettePanel: React.FC<PalettePanelProps> = ({
  tab,
  layout,
  props,
  t: translations,
  advancedPalette,
  onShowAll,
  isPremium,
  isFeaturePremium,
  onPremiumAction,
  hiddenItemIds,
  pinnedItemIds,
  activeProfile,
  isCustomizing = false,
  onToggleCustomize,
  onToggleHideItem,
  onTogglePinItem,
  onResetHidden,
}) => {
  // Optional in embeds and in tests, so the resolver never indexes into
  // undefined.
  const t = translations ?? {};
  const submenus = PALETTE_SUBMENUS[tab] ?? [];
  const pinnedSet = new Set(pinnedItemIds ?? []);

  const premiumDot = (id: string) => !isPremium && !!isFeaturePremium?.(id);

  const applyPremiumGate = (items: ResolvedPaletteItem[]): ResolvedPaletteItem[] =>
    items.map((item) =>
      !isPremium && onPremiumAction && (item.isPremium || isFeaturePremium?.(item.id))
        ? {
            ...item,
            action: (e?: React.MouseEvent<HTMLElement>) =>
              onPremiumAction(() => item.action(e), item.title),
          }
        : item,
    );

  const allResolvedSections = submenus.map((submenu) => ({
    submenu,
    items: applyPremiumGate(
      resolveSubmenuItems(submenu.items, props, { advancedPalette, t, activeProfile }),
    ),
  }));

  const pinnedItems =
    !isCustomizing && pinnedItemIds && pinnedItemIds.length > 0
      ? applyPremiumGate(
          resolveSubmenuItems([...pinnedItemIds], props, {
            advancedPalette: true,
            t,
            activeProfile,
          }),
        )
      : [];

  const tabHiddenIds = hiddenItemIds
    ? Array.from(
        new Set(
          allResolvedSections.flatMap(({ items }) =>
            items.filter((item) => hiddenItemIds.has(item.id)).map((item) => item.id),
          ),
        ),
      )
    : [];

  const sections = allResolvedSections
    .map(({ submenu, items }) => ({
      submenu,
      items:
        isCustomizing || !hiddenItemIds
          ? items
          : items.filter((item) => !hiddenItemIds.has(item.id)),
    }))
    .filter(({ submenu, items }) => items.length > 0 || !!submenu.control);

  const control = (submenu: (typeof submenus)[number]) =>
    submenu.control === 'viewMode' ? (
      <ViewModeSelect
        viewMode={props.viewMode}
        onViewModeChange={props.onViewModeChange}
        isLearningMode={props.isLearningMode}
        onLearningModeToggle={props.onLearningModeToggle}
        t={t}
        layout={layout}
      />
    ) : null;

  const showAllHint =
    !isCustomizing && !advancedPalette && onShowAll ? (
      <ShowAllHint
        question={t.cantFindButton || "Can't find the button you're looking for?"}
        action={t.seeAllButtons || 'See all the buttons'}
        onClick={onShowAll}
        layout={layout}
      />
    ) : null;

  const hiddenBadge =
    tabHiddenIds.length > 0
      ? (t.hiddenButtonsCount || '{count} hidden').replace('{count}', String(tabHiddenIds.length))
      : undefined;

  const customizeBanner =
    isCustomizing && onToggleCustomize ? (
      <CustomizeBanner
        hint={
          onTogglePinItem
            ? t.customizePaletteHintWithPin || 'Click to hide/show · ★ to pin to Favorites'
            : t.customizePaletteHint || 'Click buttons to hide or show'
        }
        doneLabel={t.done || 'Done'}
        resetLabel={t.reset || 'Reset'}
        hiddenCount={tabHiddenIds.length}
        onDone={onToggleCustomize}
        onReset={
          onResetHidden
            ? () => {
                onResetHidden(tabHiddenIds);
                trackViewerEvent('palette_customize_reset', {
                  palette_tab: tab,
                  restored_count: tabHiddenIds.length,
                });
              }
            : undefined
        }
        layout={layout}
      />
    ) : null;

  const customizeHint =
    !isCustomizing && onToggleCustomize ? (
      <CustomizeHint
        label={t.customizePaletteButtons || 'Customize buttons'}
        hiddenBadge={hiddenBadge}
        onClick={onToggleCustomize}
        layout={layout}
      />
    ) : null;

  // Nothing to offer here, even with every button shown: no hint either, which on its own read
  // as a broken, empty palette (a read-only score's Score tab). When the full palette has
  // buttons (or the user hid all buttons in this tab) the hints stay, since they are the way back.
  const fullPaletteEmpty = submenus.every(
    (submenu) =>
      !submenu.control &&
      resolveSubmenuItems(submenu.items, props, { advancedPalette: true, t }).length === 0,
  );
  if (sections.length === 0 && tabHiddenIds.length === 0 && fullPaletteEmpty) return null;

  const hideLabel = t.hideButton || 'Hide';
  const showLabel = t.showButton || 'Show';

  const button = (item: ResolvedPaletteItem, sx: object) => {
    const isHidden = isCustomizing && !!hiddenItemIds?.has(item.id);
    const cellButton = (
      <PaletteToggleButton
        key={item.id}
        value={(item.value as string) ?? item.id}
        analyticsLabel={item.id}
        selected={isCustomizing ? false : item.isStateful && item.selected}
        disabled={isCustomizing ? false : item.disabled}
        // Only `onClick` — ToggleButton fires both, so wiring `onChange` as well
        // would apply every action twice.
        onClick={(e) => {
          if (isCustomizing) {
            onToggleHideItem?.(item.id);
            trackViewerEvent('palette_button_visibility_toggle', {
              item_id: item.id,
              hidden: !isHidden,
              palette_tab: tab,
            });
            return;
          }
          trackEditorAction(item.id, 'palette', { palette_tab: tab });
          item.action(e);
        }}
        // A disabled button explains itself instead of repeating its name.
        title={
          isCustomizing
            ? `${item.title} — ${isHidden ? showLabel : hideLabel}`
            : item.disabled && item.disabledReason
              ? item.disabledReason
              : item.title
        }
        shortcut={isCustomizing || item.disabled ? undefined : item.shortcut}
        label={item.icon ? undefined : item.label}
        icon={item.icon}
        isPremium={
          !isCustomizing && !isPremium && (!!item.isPremium || !!isFeaturePremium?.(item.id))
        }
        variant={layout === 'column' ? 'engraved' : undefined}
        badgeInset
        sx={
          isHidden
            ? {
                ...sx,
                opacity: 0.3,
                filter: 'grayscale(1)',
                bgcolor: (theme: Theme) =>
                  theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
              }
            : sx
        }
      />
    );

    if (!isCustomizing) return cellButton;

    const isPinned = pinnedSet.has(item.id);
    const pinLabel = isPinned
      ? t.unpinFavorite || 'Remove from Favorites'
      : t.pinFavorite || 'Pin to Favorites';

    return (
      <Box
        key={item.id}
        sx={{
          position: 'relative',
          width: '100%',
          height: '100%',
          '&:hover .palette-pin-btn': { opacity: 1 },
        }}
      >
        {cellButton}
        {onTogglePinItem && (
          <Tooltip title={pinLabel} placement="top">
            <ButtonBase
              className="palette-pin-btn"
              aria-label={`${item.title} — ${pinLabel}`}
              aria-pressed={isPinned}
              data-analytics-label={`pin_${item.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePinItem(item.id);
                trackViewerEvent('palette_button_pin_toggle', {
                  item_id: item.id,
                  pinned: !isPinned,
                  palette_tab: tab,
                });
              }}
              sx={{
                position: 'absolute',
                top: 1,
                left: 1,
                width: 15,
                height: 15,
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isPinned ? '#f59e0b' : 'text.secondary',
                opacity: isPinned ? 1 : 0.45,
                bgcolor: (theme: Theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.85)',
                transition: 'opacity 0.15s ease, transform 0.1s ease',
                '&:hover': {
                  color: '#f59e0b',
                  transform: 'scale(1.15)',
                },
              }}
            >
              <HeroIcon icon={isPinned ? StarSolidIcon : StarIcon} sx={{ fontSize: 10 }} />
            </ButtonBase>
          </Tooltip>
        )}
        {isHidden && (
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              top: 2,
              right: 2,
              pointerEvents: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'text.secondary',
              opacity: 0.85,
            }}
          >
            <HeroIcon icon={EyeSlashIcon} sx={{ fontSize: 10 }} />
          </Box>
        )}
      </Box>
    );
  };

  // ── Desktop sidebar ────────────────────────────────────────────────────────
  if (layout === 'column') {
    const pinnedCols = 5;
    return (
      <Box
        data-analytics-context={`palette:${tab}`}
        sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
      >
        {customizeBanner}
        {pinnedItems.length > 0 && (
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.75, px: 0.25 }}>
              <HeroIcon icon={StarSolidIcon} sx={{ fontSize: 11, color: '#f59e0b' }} />
              <Typography
                variant="caption"
                sx={{
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  lineHeight: 1.4,
                  textTransform: 'uppercase',
                  color: 'text.secondary',
                }}
              >
                {t.favoritesSection || 'Favorites'}
              </Typography>
            </Box>
            <Box
              sx={{
                ...gridSx,
                gridTemplateColumns: `repeat(${Math.min(pinnedItems.length, pinnedCols)}, minmax(0, 1fr))`,
              }}
            >
              {pinnedItems.map((item, i) => {
                const radii = cornerRadii(
                  i,
                  pinnedItems.length,
                  Math.min(pinnedItems.length, pinnedCols),
                );
                return button(item, {
                  ...cellSx,
                  borderRadius: radii.cell,
                  '--ring-radius': radii.ring,
                });
              })}
              {pinnedItems.length > pinnedCols &&
                (() => {
                  const missing = (pinnedCols - (pinnedItems.length % pinnedCols)) % pinnedCols;
                  return missing > 0 ? (
                    <Box
                      aria-hidden
                      sx={{
                        bgcolor: (theme: Theme) =>
                          theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
                        height: 34,
                        gridColumn: `span ${missing}`,
                        borderBottomRightRadius: `${GRID_RADIUS - 1}px`,
                      }}
                    />
                  ) : null;
                })()}
            </Box>
          </Box>
        )}
        {sections.map(({ submenu, items }) => {
          const label = t[submenu.labelKey] || submenu.labelKey;
          const desc = submenu.descKey ? t[submenu.descKey] : undefined;
          const cols = submenu.columns || 2;

          return (
            <Box key={submenu.id}>
              <PaletteSectionLabel>{label}</PaletteSectionLabel>
              {desc && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ mt: -0.25, mb: 0.75, display: 'block', fontSize: '0.68rem' }}
                >
                  {desc}
                </Typography>
              )}

              {submenu.id === 'colors' ? (
                <ColorSwatches
                  items={items}
                  premiumDot={premiumDot}
                  size={24}
                  tab={tab}
                  isCustomizing={isCustomizing}
                  hiddenItemIds={hiddenItemIds}
                  onToggleHideItem={onToggleHideItem}
                  hideLabel={hideLabel}
                  showLabel={showLabel}
                />
              ) : submenu.layout === 'list' ? (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                  {control(submenu)}
                  {items.map((item) => {
                    const isHidden = isCustomizing && !!hiddenItemIds?.has(item.id);
                    return (
                      <Box
                        key={item.id}
                        sx={{
                          position: 'relative',
                          opacity: isHidden ? 0.42 : 1,
                          transition: 'opacity 0.15s ease',
                        }}
                      >
                        <PaletteMenuRow
                          analyticsLabel={item.id}
                          label={item.title}
                          description={
                            (item.descKey ? t[item.descKey as string] : undefined) ||
                            t[`${item.id}Desc`] ||
                            item.desc ||
                            ''
                          }
                          icon={item.icon ?? <Box sx={{ fontSize: 15 }}>{item.label}</Box>}
                          onClick={(e) => {
                            if (isCustomizing) {
                              onToggleHideItem?.(item.id);
                              trackViewerEvent('palette_button_visibility_toggle', {
                                item_id: item.id,
                                hidden: !isHidden,
                                palette_tab: tab,
                              });
                              return;
                            }
                            trackEditorAction(item.id, 'palette', { palette_tab: tab });
                            item.action(e as React.MouseEvent<HTMLElement>);
                          }}
                          selected={isCustomizing ? false : item.isStateful && item.selected}
                          accent="slate"
                          isPremium={!isCustomizing && !isPremium && !!item.isPremium}
                          isToggle={!isCustomizing && item.isToggle}
                        />
                        {isHidden && (
                          <Box
                            aria-hidden
                            sx={{
                              position: 'absolute',
                              top: '50%',
                              right: 10,
                              transform: 'translateY(-50%)',
                              pointerEvents: 'none',
                              color: 'text.secondary',
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            <HeroIcon icon={EyeSlashIcon} sx={{ fontSize: 15 }} />
                          </Box>
                        )}
                      </Box>
                    );
                  })}
                </Box>
              ) : (
                <Box
                  sx={{
                    ...gridSx,
                    gridTemplateColumns: `repeat(${Math.min(items.length, cols)}, minmax(0, 1fr))`,
                  }}
                >
                  {items.map((item, i) => {
                    const radii = cornerRadii(i, items.length, Math.min(items.length, cols));
                    return button(item, {
                      ...cellSx,
                      borderRadius: radii.cell,
                      '--ring-radius': radii.ring,
                    });
                  })}
                  {/* Keep the grid rectangular so the border reads as one block. */}
                  {items.length > cols &&
                    (() => {
                      const missing = (cols - (items.length % cols)) % cols;
                      return missing > 0 ? (
                        <Box
                          aria-hidden
                          sx={{
                            // Tinted, so the padding reads as the end of the
                            // group rather than a button that failed to draw.
                            bgcolor: (theme: Theme) =>
                              theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
                            height: 34,
                            gridColumn: `span ${missing}`,
                            borderBottomRightRadius: `${GRID_RADIUS - 1}px`,
                          }}
                        />
                      ) : null;
                    })()}
                </Box>
              )}
            </Box>
          );
        })}
        {showAllHint}
        {customizeHint}
      </Box>
    );
  }

  // ── Phone strip ────────────────────────────────────────────────────────────
  // Groups wrap onto as many rows as they need. A single `max-content` row was
  // what made this scroll for nine screens on a 375px viewport. Each group sits
  // on its own tinted pill rather than between dividers: once groups wrap, a
  // divider ends up dangling at the end or start of a row.
  return (
    <Box
      data-analytics-context={`palette:${tab}`}
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.75,
        py: 0.75,
        width: '100%',
      }}
    >
      {customizeBanner}
      {sections.map(({ submenu, items }) => (
        <Box
          key={submenu.id}
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 0.25,
            alignItems: 'center',
            p: 0.25,
            borderRadius: '8px',
            bgcolor: (theme: Theme) =>
              theme.palette.mode === 'dark' ? 'background.default' : PALETTE_SUBTLE_BG,
            border: '1px solid',
            borderColor: 'divider',
          }}
          role="group"
          aria-label={t[submenu.labelKey] || submenu.labelKey}
        >
          {submenu.id === 'colors' ? (
            <Box sx={{ p: 0.5 }}>
              <ColorSwatches
                items={items}
                premiumDot={premiumDot}
                size={26}
                tab={tab}
                isCustomizing={isCustomizing}
                hiddenItemIds={hiddenItemIds}
                onToggleHideItem={onToggleHideItem}
                hideLabel={hideLabel}
                showLabel={showLabel}
              />
            </Box>
          ) : (
            <>
              {control(submenu)}
              {items.map((item) => {
                // A word ("Voice 1", "JOIN", "To Coda") needs more room than a
                // glyph, so text-labelled buttons get a wider cell.
                // Voice buttons carry a colour dot, so their label is a node.
                const isWord =
                  !item.icon &&
                  ((typeof item.label === 'string' && item.label.length > 2) ||
                    /^voice\d$/.test(item.id));
                const cellW = isWord ? 64 : 36;
                return (
                  // PaletteToggleButton wraps itself in a `width: 100%` box so
                  // it can fill a grid cell. In a wrapping row that would give
                  // every button its own line, so each gets a sized cell.
                  <Box key={item.id} sx={{ width: cellW, height: 34, flex: '0 0 auto' }}>
                    {button(item, {
                      ...engravedButtonStyle,
                      ...(paletteCellStateSx as object),
                      width: cellW,
                      minWidth: cellW,
                      height: 34,
                      px: 0.5,
                      borderRadius: '6px',
                      fontSize: isWord ? '0.7rem' : '0.95rem',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    })}
                  </Box>
                );
              })}
            </>
          )}
        </Box>
      ))}
      {showAllHint}
      {customizeHint}
    </Box>
  );
};
