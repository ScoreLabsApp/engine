import {
  ArrowsUpDownIcon,
  Bars3BottomLeftIcon,
  BookOpenIcon,
  ChevronDownIcon,
  DocumentTextIcon,
  SparklesIcon,
  ViewColumnsIcon,
} from '@heroicons/react/24/outline';
import { Box, ButtonBase, Divider, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { Piano } from 'lucide-react';
import React, { useState } from 'react';

import { ViewMode } from '../../../models/types';
import { PaletteMenuRow } from './PaletteButtons';
import { HeroIcon } from './ToolbarIcons';
import { DROPDOWN_MENU_ITEM_SX, DROPDOWN_MENU_PAPER_PROPS } from './ToolbarStyles';

/**
 * The view-mode picker for the palette's Score menu. It offers the same modes,
 * in the same order, as the dropdown in the editor's top bar, so the two never
 * disagree about what views exist.
 *
 * Waterfall is not a view mode in the viewer: it is learning mode laid over the
 * current view, so choosing it turns learning mode on and choosing any other
 * mode turns it off.
 */
export interface ViewModeSelectProps {
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  isLearningMode?: boolean;
  onLearningModeToggle?: (val: boolean) => void;
  t: Record<string, string>;
  layout: 'column' | 'row';
}

type Choice = ViewMode | 'waterfall';

export const ViewModeSelect: React.FC<ViewModeSelectProps> = ({
  viewMode = ViewMode.Flow,
  onViewModeChange,
  isLearningMode,
  onLearningModeToggle,
  t,
  layout,
}) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  const options: { id: Choice; label: string; icon: React.ReactNode }[] = [
    {
      id: ViewMode.Flow,
      label: t.flowView || 'Flow View',
      icon: <HeroIcon icon={Bars3BottomLeftIcon} sx={{ fontSize: 18 }} />,
    },
    {
      id: ViewMode.Paginated,
      label: t.pageView || 'Page View',
      icon: <HeroIcon icon={DocumentTextIcon} sx={{ fontSize: 18 }} />,
    },
    {
      id: ViewMode.Strip,
      label: t.stripView || 'Strip View',
      icon: <HeroIcon icon={ViewColumnsIcon} sx={{ fontSize: 18 }} />,
    },
    {
      id: ViewMode.Scroll,
      label: t.scrollView || 'Scroll View',
      icon: <HeroIcon icon={ArrowsUpDownIcon} sx={{ fontSize: 18 }} />,
    },
    {
      id: ViewMode.Performance,
      label: t.performanceView || 'Performance',
      icon: <HeroIcon icon={BookOpenIcon} sx={{ fontSize: 18 }} />,
    },
    {
      id: 'waterfall',
      label: t.waterfallView || 'Waterfall',
      icon: <Piano size={18} />,
    },
    {
      id: ViewMode.Maestro,
      label: t.conductorStage || 'Conductor Stage',
      icon: <HeroIcon icon={SparklesIcon} sx={{ fontSize: 18 }} />,
    },
  ];

  const current: Choice = isLearningMode ? 'waterfall' : viewMode;
  const active = options.find((o) => o.id === current) ?? options[0];

  const choose = (id: Choice) => {
    setAnchor(null);
    if (id === 'waterfall') {
      onLearningModeToggle?.(true);
      return;
    }
    if (isLearningMode) onLearningModeToggle?.(false);
    onViewModeChange?.(id);
  };

  const open = (e: React.MouseEvent<HTMLElement>) => setAnchor(e.currentTarget);

  return (
    <>
      {layout === 'column' ? (
        <PaletteMenuRow
          label={active.label}
          icon={active.icon}
          onClick={(e) => e && open(e)}
          hasDropdown
        />
      ) : (
        <Tooltip title={active.label}>
          <ButtonBase
            onClick={open}
            aria-label={active.label}
            aria-haspopup="menu"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.25,
              height: 34,
              px: 0.75,
              borderRadius: '6px',
              color: 'text.secondary',
              bgcolor: 'background.paper',
            }}
          >
            {active.icon}
            <HeroIcon icon={ChevronDownIcon} sx={{ fontSize: 12, opacity: 0.6 }} />
          </ButtonBase>
        </Tooltip>
      )}
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        PaperProps={DROPDOWN_MENU_PAPER_PROPS}
      >
        {options.flatMap((o) => {
          const selected = o.id === current;
          const item = (
            <MenuItem
              key={o.id}
              onClick={() => choose(o.id)}
              selected={selected}
              sx={DROPDOWN_MENU_ITEM_SX}
            >
              <Box sx={{ display: 'flex', color: 'inherit' }}>{o.icon}</Box>
              <ListItemText
                primary={o.label}
                primaryTypographyProps={{ variant: 'body2', fontWeight: selected ? 600 : 500 }}
              />
            </MenuItem>
          );
          // Waterfall and Maestro are practice/performance experiences rather
          // than ways of laying out the score, as in the top bar.
          return o.id === 'waterfall' ? [<Divider key="divider" sx={{ my: 0.5 }} />, item] : [item];
        })}
      </Menu>
    </>
  );
};
