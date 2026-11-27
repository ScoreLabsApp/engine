import { MusicNote } from '@mui/icons-material';
import { Box, Button, Grid, Paper, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

import { Clef } from '../../models/types';
import {
  drawBass8vaBassaClef,
  drawBassClef,
  drawCClef,
  drawPercussionClef,
  drawTreble8vaBassaClef,
  drawTrebleClef,
} from '../../rendering/glyphs/ClefGlyphs';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface ClefDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (clef: Clef) => void;
  currentClef?: Clef;
}

export function ClefDialog({ open, onClose, onSave, currentClef }: ClefDialogProps) {
  const { t } = useTranslation();
  const [clef, setClef] = useState<Clef>(Clef.Treble);

  useEffect(() => {
    if (open) {
      setClef(currentClef || Clef.Treble);
    }
  }, [open, currentClef]);

  const handleSave = () => {
    onSave(clef);
    onClose();
  };

  const CLEF_OPTIONS = [
    { value: Clef.Treble, label: t.clefTreble },
    { value: Clef.Bass, label: t.clefBass },
    { value: Clef.Alto, label: t.clefAlto },
    { value: Clef.Tenor, label: t.clefTenor },
    { value: Clef.Soprano, label: t.clefSoprano },
    { value: Clef.MezzoSoprano, label: t.clefMezzoSoprano },
    { value: Clef.Baritone, label: t.clefBaritone },
    { value: Clef.FrenchViolin, label: t.clefFrenchViolin },
    { value: Clef.Treble8vaBassa, label: t.clefTenorG },
    { value: Clef.Treble8vaAlta, label: t.clefTreble8va },
    { value: Clef.Treble15maAlta, label: t.clefTreble15ma },
    { value: Clef.Bass8vaBassa, label: t.clefBass8 },
    { value: Clef.Bass8vaAlta, label: t.clefBass8va },
    { value: Clef.Bass15maBassa, label: t.clefBass15mb },
    { value: Clef.Percussion, label: t.clefPercussion },
    { value: Clef.Tab, label: t.clefTab },
  ];

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<MusicNote sx={{ fontSize: 20 }} />}
      title={t.clefDialogTitle}
      subtitle={t.clefDialogSubtitle}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.clefApply}
          </Button>
        </>
      }
    >
      <Box sx={{ mt: 1 }}>
        <Grid container spacing={1.5}>
          {CLEF_OPTIONS.map((option) => (
            <Grid size={{ xs: 4 }} key={option.value}>
              <Paper
                elevation={clef === option.value ? 3 : 0}
                onClick={() => setClef(option.value)}
                sx={{
                  p: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  cursor: 'pointer',
                  borderRadius: '12px',
                  border: '2px solid',
                  borderColor: clef === option.value ? 'primary.main' : 'divider',
                  bgcolor:
                    clef === option.value
                      ? (theme) =>
                          theme.palette.mode === 'dark'
                            ? 'rgba(144, 202, 249, 0.08)'
                            : 'rgba(25, 118, 210, 0.04)'
                      : 'background.paper',
                  transition: 'all 0.2s',
                  '&:hover': {
                    borderColor: 'primary.light',
                  },
                }}
              >
                <ClefPreview type={option.value} />
                <Typography variant="caption" sx={{ fontWeight: 700, mt: 0.5 }}>
                  {option.label}
                </Typography>
              </Paper>
            </Grid>
          ))}
        </Grid>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
          {t.clefApplyNote}
        </Typography>
      </Box>
    </BaseDialog>
  );
}

function ClefPreview({ type }: { type: Clef }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const ls = 8;
    const midY = height / 2;

    // Draw 5 staff lines
    ctx.strokeStyle = '#ddd';
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(5, midY + i * ls);
      ctx.lineTo(width - 5, midY + i * ls);
      ctx.stroke();
    }

    // Draw clef
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    if (type === Clef.Treble || type === Clef.Treble8vaAlta || type === Clef.Treble15maAlta) {
      drawTrebleClef(ctx, width / 2 - 9, midY + ls * 2, ls);
      if (type === Clef.Treble8vaAlta || type === Clef.Treble15maAlta) {
        ctx.font = 'bold italic 8px serif';
        ctx.textAlign = 'center';
        ctx.fillText(type === Clef.Treble15maAlta ? '15' : '8', width / 2, midY - ls * 2.5);
      }
    } else if (type === Clef.FrenchViolin) {
      drawTrebleClef(ctx, width / 2 - 9, midY + ls * 3, ls);
    } else if (type === Clef.Treble8vaBassa) {
      drawTreble8vaBassaClef(ctx, width / 2 - 12, midY + ls * 2, ls);
    } else if (type === Clef.Bass || type === Clef.Bass8vaAlta || type === Clef.Bass15maBassa) {
      drawBassClef(ctx, width / 2 - 13, midY, ls);
      if (type === Clef.Bass8vaAlta || type === Clef.Bass15maBassa) {
        ctx.font = 'bold italic 8px serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          type === Clef.Bass15maBassa ? '15' : '8',
          width / 2 - 4,
          type === Clef.Bass8vaAlta ? midY - ls * 2.5 : midY + ls * 2.8,
        );
      }
    } else if (type === Clef.Bass8vaBassa) {
      drawBass8vaBassaClef(ctx, width / 2 - 13, midY, ls);
    } else if (type === Clef.Soprano) {
      drawCClef(ctx, width / 2 - 11, midY, ls, -4);
    } else if (type === Clef.MezzoSoprano) {
      drawCClef(ctx, width / 2 - 11, midY, ls, -2);
    } else if (type === Clef.Alto) {
      drawCClef(ctx, width / 2 - 11, midY, ls, 0);
    } else if (type === Clef.Tenor) {
      drawCClef(ctx, width / 2 - 11, midY, ls, 2);
    } else if (type === Clef.Baritone) {
      drawCClef(ctx, width / 2 - 11, midY, ls, 4);
    } else if (type === Clef.Percussion) {
      drawPercussionClef(ctx, width / 2 - 8, midY, ls);
    } else if (type === Clef.Tab) {
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TAB', width / 2, midY);
    }
  }, [type]);

  return <canvas ref={canvasRef} width={70} height={60} style={{ width: 70, height: 60 }} />;
}
