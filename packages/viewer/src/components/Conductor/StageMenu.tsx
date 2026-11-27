import { Chair, Check, Lock, OpenWith, ViewInAr } from '@mui/icons-material';
import {
  Box,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import { VENUES, VenueId, VenueInfo, canUseVenue } from './venues';

export interface StageMenuProps {
  /** The hall, or null where halls can't be shown (the flat 2D stage). */
  venue: VenueId | null;
  hasPremium: boolean;
  onVenueChange: (venue: VenueId) => void;
  /** A Premium hall was picked without Premium: the host shows its upgrade prompt. */
  onRequestPremium?: (venue: VenueId) => void;
  /** Absent where the seating can't be changed (read-only score, 2D stage). */
  onArrange?: () => void;
  /** The stage being shown; absent where 3D can't run, so there's nothing to switch. */
  stageView?: '3d' | '2d';
  onToggleStageView?: () => void;
}

const NAME_KEYS = {
  'concert-hall': 'maestroVenueConcertHall',
  palau: 'maestroVenuePalau',
  liceu: 'maestroVenueLiceu',
  scala: 'maestroVenueScala',
  musikverein: 'maestroVenueMusikverein',
  concertgebouw: 'maestroVenueConcertgebouw',
  'royal-albert-hall': 'maestroVenueRoyalAlbertHall',
  'carnegie-hall': 'maestroVenueCarnegieHall',
  'philharmonie-berlin': 'maestroVenuePhilharmonieBerlin',
  elbphilharmonie: 'maestroVenueElbphilharmonie',
  'disney-hall': 'maestroVenueDisneyHall',
  'sydney-opera-house': 'maestroVenueSydney',
} as const satisfies Record<VenueId, string>;

function Swatch({ venue }: { venue: VenueInfo }): React.JSX.Element {
  const [walls, accent] = venue.colors;
  return (
    <Box
      aria-hidden
      sx={{
        width: 22,
        height: 22,
        borderRadius: '50%',
        border: '1px solid rgba(255,255,255,0.25)',
        background: `linear-gradient(135deg, ${walls} 0 55%, ${accent} 55% 100%)`,
      }}
    />
  );
}

/** Everything about the stage itself, out of the way of the music: hall, seating, 2D or 3D. */
export function StageMenu({
  venue,
  hasPremium,
  onVenueChange,
  onRequestPremium,
  onArrange,
  stageView,
  onToggleStageView,
}: StageMenuProps): React.JSX.Element | null {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!venue && !onArrange && !onToggleStageView) return null;

  const pick = (info: VenueInfo) => {
    setAnchor(null);
    if (!canUseVenue(info, hasPremium)) onRequestPremium?.(info.id);
    else if (info.id !== venue) onVenueChange(info.id);
  };

  return (
    <>
      <Button
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        startIcon={<Chair />}
        sx={{
          bgcolor: 'rgba(15, 23, 42, 0.85)',
          color: '#e2e8f0',
          border: '1px solid rgba(255,255,255,0.2)',
          textTransform: 'none',
          fontWeight: 700,
          px: 1.5,
          '&:hover': { bgcolor: 'rgba(30, 41, 59, 0.95)' },
        }}
      >
        {t.maestroStage}
      </Button>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        // Above the stage, which sits over the editor at 1400.
        sx={{ zIndex: 1600 }}
        slotProps={{
          paper: {
            sx: {
              bgcolor: 'rgba(15, 23, 42, 0.97)',
              color: '#e2e8f0',
              border: '1px solid rgba(255,255,255,0.12)',
              minWidth: 270,
            },
          },
        }}
      >
        {venue && (
          <ListSubheader sx={{ bgcolor: 'transparent', color: '#94a3b8', lineHeight: '32px' }}>
            {t.maestroHall}
          </ListSubheader>
        )}
        {venue &&
          VENUES.map((info) => {
            const locked = !canUseVenue(info, hasPremium);
            const current = info.id === venue;
            return (
              <MenuItem key={info.id} selected={current} onClick={() => pick(info)}>
                <ListItemIcon>
                  <Swatch venue={info} />
                </ListItemIcon>
                <ListItemText primary={t[NAME_KEYS[info.id]]} />
                {locked ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 1.5 }}>
                    <Lock sx={{ fontSize: 14, color: '#f59e0b' }} />
                    <Typography variant="caption" sx={{ color: '#f59e0b', fontWeight: 700 }}>
                      Premium
                    </Typography>
                  </Box>
                ) : (
                  current && <Check sx={{ fontSize: 18, color: '#f59e0b', ml: 1.5 }} />
                )}
              </MenuItem>
            );
          })}
        {venue && (onArrange || onToggleStageView) && (
          <Divider sx={{ borderColor: 'rgba(255,255,255,0.12)' }} />
        )}
        {onArrange && (
          <MenuItem
            onClick={() => {
              setAnchor(null);
              onArrange();
            }}
          >
            <ListItemIcon>
              <OpenWith sx={{ color: '#cbd5e1' }} />
            </ListItemIcon>
            <ListItemText primary={t.maestroArrangeStage} />
          </MenuItem>
        )}
        {onToggleStageView && (
          <MenuItem
            onClick={() => {
              setAnchor(null);
              onToggleStageView();
            }}
          >
            <ListItemIcon>
              <ViewInAr sx={{ color: '#cbd5e1' }} />
            </ListItemIcon>
            <ListItemText
              primary={stageView === '3d' ? t.maestroSwitchTo2D : t.maestroSwitchTo3D}
            />
          </MenuItem>
        )}
      </Menu>
    </>
  );
}
