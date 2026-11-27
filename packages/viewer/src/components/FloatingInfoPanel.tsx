import { Close } from '@mui/icons-material';
import { Box, IconButton, SxProps, Theme, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';

export interface FloatingInfoPanelProps {
  show: boolean;
  icon?: React.ReactNode;
  statusColor?: string;
  bgColor?: string;
  color?: string;
  shadowColor?: string;
  text: string | React.ReactNode;
  sx?: SxProps<Theme>;
  featureKey?: string;
}

export const FloatingInfoPanel: React.FC<FloatingInfoPanelProps> = ({
  show,
  icon,
  statusColor,
  bgColor,
  color,
  shadowColor,
  text,
  sx,
  featureKey,
}) => {
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    if (featureKey) {
      const hidden = localStorage.getItem(`hide_info_${featureKey}`);

      if (hidden === 'true') {
        setIsDismissed(true);
      }
    }
  }, [featureKey]);

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDismissed(true);
    if (featureKey) {
      localStorage.setItem(`hide_info_${featureKey}`, 'true');
    }
  };

  if (!show || isDismissed) return null;

  return (
    <Box
      sx={{
        position: 'absolute',
        bottom: 24,
        right: 24,
        bgcolor: bgColor || 'rgba(51, 168, 84, 0.85)',
        color: color || '#fff',
        px: 3,
        py: 1.5,
        borderRadius: 3, // Slightly rounder for premium feel
        backdropFilter: 'blur(10px)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        boxShadow: `0 8px 32px ${shadowColor || 'rgba(0, 0, 0, 0.15)'}`,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        zIndex: 1000,
        pointerEvents: 'auto', // Changed to auto to allow clicking the close button
        animation: 'slideUp 0.3s ease-out forwards',
        '@keyframes slideUp': {
          from: { opacity: 0, transform: 'translateY(20px)' },
          to: { opacity: 1, transform: 'translateY(0)' },
        },
        ...sx,
      }}
    >
      {statusColor && (
        <Box
          sx={{
            width: 8,
            height: 8,
            bgcolor: statusColor,
            borderRadius: '50%',
            boxShadow: `0 0 12px ${statusColor}`,
          }}
        />
      )}
      {icon}
      {typeof text === 'string' ? (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {text}
        </Typography>
      ) : (
        text
      )}
      <IconButton
        size="small"
        onClick={handleDismiss}
        sx={{
          color: 'inherit',
          opacity: 0.7,
          ml: 0.5,
          '&:hover': { opacity: 1, bgcolor: 'rgba(255, 255, 255, 0.1)' },
        }}
      >
        <Close fontSize="small" />
      </IconButton>
    </Box>
  );
};
