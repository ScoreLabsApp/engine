import { Box, type BoxProps } from '@mui/material';

import logo from '../assets/logo_green.svg';

interface LogoProps extends BoxProps {
  size?: number | string;
}

export function Logo({ size = 40, sx, ...props }: LogoProps) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: '12px',
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 0,
        ...sx,
      }}
      {...props}
    >
      <Box
        component="img"
        src={logo}
        sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
        alt="ScoreLabs Logo"
      />
    </Box>
  );
}
