import { FitScreen, ZoomIn, ZoomOut } from '@mui/icons-material';
import { Box, IconButton, Tooltip } from '@mui/material';
import React from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import { STRIP_ZOOM_STEPS, StripZoom, nextStripZoom } from './conductorPrefs';

export interface StripZoomControlsProps {
  zoom: StripZoom;
  /** The size in use now; with 'fit' it is whatever fits. */
  shownZoom: number;
  onChange: (zoom: StripZoom) => void;
}

const buttonSx = {
  width: 22,
  height: 22,
  color: '#cbd5e1',
  '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' },
  '&.Mui-disabled': { color: 'rgba(203, 213, 225, 0.3)' },
};

/** Zoom out, the current size, zoom in, and fit every part: on the rim of the music stand. */
export function StripZoomControls({
  zoom,
  shownZoom,
  onChange,
}: StripZoomControlsProps): React.JSX.Element {
  const { t } = useTranslation();
  const smallest = STRIP_ZOOM_STEPS[0];
  const largest = STRIP_ZOOM_STEPS[STRIP_ZOOM_STEPS.length - 1];
  const fitted = zoom === 'fit';

  return (
    <Box
      role="group"
      aria-label={t.zoomLevel}
      sx={{
        position: 'absolute',
        right: 8,
        top: '50%',
        transform: 'translateY(-50%)',
        display: 'flex',
        alignItems: 'center',
        gap: 0.25,
        letterSpacing: 0,
      }}
    >
      <Tooltip title={t.zoomOut}>
        <span>
          <IconButton
            size="small"
            aria-label={t.zoomOut}
            disabled={shownZoom <= smallest + 0.001}
            onClick={() => onChange(nextStripZoom(shownZoom, -1))}
            sx={buttonSx}
          >
            <ZoomOut sx={{ fontSize: 16 }} />
          </IconButton>
        </span>
      </Tooltip>
      <Box
        component="span"
        role="status"
        sx={{
          minWidth: 38,
          textAlign: 'center',
          fontSize: 11,
          fontWeight: 700,
          color: '#e2e8f0',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {Math.round(shownZoom * 100)}%
      </Box>
      <Tooltip title={t.zoomIn}>
        <span>
          <IconButton
            size="small"
            aria-label={t.zoomIn}
            disabled={shownZoom >= largest - 0.001}
            onClick={() => onChange(nextStripZoom(shownZoom, 1))}
            sx={buttonSx}
          >
            <ZoomIn sx={{ fontSize: 16 }} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t.maestroStripFit}>
        <IconButton
          size="small"
          aria-label={t.maestroStripFit}
          aria-pressed={fitted}
          onClick={() => onChange('fit')}
          sx={{
            ...buttonSx,
            color: fitted ? '#f59e0b' : '#cbd5e1',
            bgcolor: fitted ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
          }}
        >
          <FitScreen sx={{ fontSize: 16 }} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
