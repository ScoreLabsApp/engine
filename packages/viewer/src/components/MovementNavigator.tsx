import {
  AddRounded,
  ChevronLeftRounded,
  ChevronRightRounded,
  DragIndicatorRounded,
  EditRounded,
  LibraryMusicRounded,
  VisibilityOffRounded,
  VisibilityRounded,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { MovementInfo, toRomanNumeral } from '@scorelabs/core';
import React, { useRef, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';

export interface MovementNavigatorProps {
  movements: MovementInfo[];
  currentMovementIndex: number;
  onSelectMovement: (movement: MovementInfo) => void;
  onEditMovement?: (movement: MovementInfo) => void;
  onAddMovement?: () => void;
  onReorderMovements?: (fromIndex: number, toIndex: number) => void;
  onToggleMovementVisibility?: (movementIndex: number) => void;
  hiddenMovementIndices?: number[];
  isEditMode?: boolean;
}

export function MovementNavigator({
  movements,
  currentMovementIndex,
  onSelectMovement,
  onEditMovement,
  onAddMovement,
  onReorderMovements,
  onToggleMovementVisibility,
  hiddenMovementIndices = [],
  isEditMode = false,
}: MovementNavigatorProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const isWide = useMediaQuery(theme.breakpoints.up('md'));
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const hasDraggedRef = useRef(false);

  // If there are no multiple movements or screen is very narrow, do not show
  if (movements.length <= 1 || !isWide) {
    return null;
  }

  const isDark = theme.palette.mode === 'dark';
  const isDragAllowed = !isCollapsed && Boolean(onReorderMovements) && movements.length > 1;

  return (
    <Paper
      elevation={0}
      sx={{
        position: 'absolute',
        right: 16,
        top: '50%',
        transform: 'translateY(-50%)',
        zIndex: 1050,
        borderRadius: '16px',
        bgcolor: isDark ? 'rgba(15, 23, 42, 0.82)' : 'rgba(255, 255, 255, 0.88)',
        backdropFilter: 'blur(16px)',
        border: '1px solid',
        borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
        boxShadow: isDark ? '0 12px 36px rgba(0, 0, 0, 0.45)' : '0 12px 36px rgba(0, 0, 0, 0.12)',
        p: isCollapsed ? 0.75 : 1.25,
        width: isCollapsed ? 'auto' : 240,
        maxWidth: 270,
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'space-between',
          mb: 1,
          px: isCollapsed ? 0 : 0.5,
        }}
      >
        {!isCollapsed && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <LibraryMusicRounded sx={{ fontSize: 18, color: 'primary.main' }} />
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                fontSize: '0.75rem',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'text.secondary',
              }}
            >
              {t.movements}
            </Typography>
          </Box>
        )}

        <Tooltip title={isCollapsed ? t.expandMovements : t.collapseMovements} placement="left">
          <IconButton
            size="small"
            onClick={() => setIsCollapsed(!isCollapsed)}
            sx={{
              p: 0.5,
              color: 'text.secondary',
              '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
            }}
          >
            {isCollapsed ? (
              <ChevronLeftRounded fontSize="small" />
            ) : (
              <ChevronRightRounded fontSize="small" />
            )}
          </IconButton>
        </Tooltip>
      </Box>

      {/* Movements list */}
      <Stack spacing={0.75}>
        {movements.map((mvt) => {
          const isActive = mvt.index === currentMovementIndex;
          const isHidden = hiddenMovementIndices.includes(mvt.index);
          const roman = mvt.movementNumber || toRomanNumeral(mvt.index + 1);
          const title = mvt.movementTitle || `${t.movementNumber} ${roman}`;
          const measureSpan = `m. ${mvt.startMeasureIndex + 1}–${mvt.endMeasureIndex + 1}`;
          const isThisItemDragging = draggedIndex === mvt.index;
          const isThisItemDropTarget =
            dropTargetIndex === mvt.index && draggedIndex !== null && draggedIndex !== mvt.index;

          if (isCollapsed) {
            return (
              <Tooltip
                key={mvt.index}
                title={`${roman}. ${title} (${measureSpan})${isHidden ? ` — ${t.movementHidden || 'Hidden'}` : ''}`}
                placement="left"
              >
                <Box
                  component="button"
                  type="button"
                  onClick={() => onSelectMovement(mvt)}
                  sx={{
                    border: 'none',
                    outline: 'none',
                    cursor: 'pointer',
                    width: 34,
                    height: 34,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    transition: 'all 0.15s ease',
                    bgcolor: isActive ? 'primary.main' : 'action.hover',
                    color: isActive ? 'primary.contrastText' : 'text.primary',
                    opacity: isHidden ? 0.45 : 1,
                    textDecoration: isHidden ? 'line-through' : 'none',
                    boxShadow: isActive ? '0 2px 8px rgba(37,99,235,0.35)' : 'none',
                    '&:hover': {
                      bgcolor: isActive ? 'primary.dark' : 'action.selected',
                      transform: 'scale(1.05)',
                      opacity: isHidden ? 0.8 : 1,
                    },
                  }}
                >
                  {roman}
                </Box>
              </Tooltip>
            );
          }

          return (
            <Box
              key={mvt.index}
              draggable={isDragAllowed}
              onDragStart={(e) => {
                if (!isDragAllowed) return;
                hasDraggedRef.current = true;
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(mvt.index));
                setDraggedIndex(mvt.index);
              }}
              onDragOver={(e) => {
                if (!isDragAllowed || draggedIndex === null) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropTargetIndex !== mvt.index) {
                  setDropTargetIndex(mvt.index);
                }
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                if (dropTargetIndex === mvt.index) {
                  setDropTargetIndex(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedIndex !== null && draggedIndex !== mvt.index && onReorderMovements) {
                  onReorderMovements(draggedIndex, mvt.index);
                }
                setDraggedIndex(null);
                setDropTargetIndex(null);
                setTimeout(() => {
                  hasDraggedRef.current = false;
                }, 50);
              }}
              onDragEnd={() => {
                setDraggedIndex(null);
                setDropTargetIndex(null);
                setTimeout(() => {
                  hasDraggedRef.current = false;
                }, 50);
              }}
              onClick={() => {
                if (hasDraggedRef.current) {
                  hasDraggedRef.current = false;
                  return;
                }
                onSelectMovement(mvt);
              }}
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                p: 0.75,
                borderRadius: '10px',
                cursor: isDragAllowed ? 'grab' : 'pointer',
                transition: 'all 0.18s ease',
                opacity: isThisItemDragging ? 0.35 : isHidden ? 0.55 : 1,
                transform: isThisItemDragging
                  ? 'scale(0.96)'
                  : isThisItemDropTarget
                    ? 'translateY(-2px)'
                    : 'none',
                bgcolor: isThisItemDropTarget
                  ? isDark
                    ? 'rgba(59, 130, 246, 0.28)'
                    : 'rgba(59, 130, 246, 0.16)'
                  : isActive
                    ? isDark
                      ? 'rgba(37, 99, 235, 0.22)'
                      : 'rgba(37, 99, 235, 0.1)'
                    : 'transparent',
                border: '1px solid',
                borderColor: isThisItemDropTarget
                  ? 'primary.main'
                  : isActive
                    ? isDark
                      ? 'rgba(96, 165, 250, 0.35)'
                      : 'rgba(37, 99, 235, 0.3)'
                    : 'transparent',
                boxShadow: isThisItemDropTarget ? '0 0 0 2px rgba(37, 99, 235, 0.35)' : 'none',
                '&:hover': {
                  bgcolor: isThisItemDropTarget
                    ? isDark
                      ? 'rgba(59, 130, 246, 0.32)'
                      : 'rgba(59, 130, 246, 0.2)'
                    : isActive
                      ? isDark
                        ? 'rgba(37, 99, 235, 0.28)'
                        : 'rgba(37, 99, 235, 0.15)'
                      : 'action.hover',
                  transform: isThisItemDragging ? 'scale(0.96)' : 'translateX(-2px)',
                },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, flex: 1 }}>
                {isDragAllowed && (
                  <Tooltip title={t.reorderMovements} placement="left">
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'text.disabled',
                        cursor: isThisItemDragging ? 'grabbing' : 'grab',
                        opacity: 0.6,
                        flexShrink: 0,
                        '&:hover': { opacity: 1, color: 'primary.main' },
                      }}
                    >
                      <DragIndicatorRounded sx={{ fontSize: 16 }} />
                    </Box>
                  </Tooltip>
                )}

                <Chip
                  label={roman}
                  size="small"
                  sx={{
                    height: 22,
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: isDragAllowed ? 'grab' : 'pointer',
                    bgcolor: isActive ? 'primary.main' : 'action.selected',
                    color: isActive ? 'primary.contrastText' : 'text.primary',
                    flexShrink: 0,
                  }}
                />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{
                      fontWeight: isActive ? 700 : 500,
                      fontSize: '0.8rem',
                      lineHeight: 1.2,
                      color: isActive
                        ? 'primary.main'
                        : isHidden
                          ? 'text.secondary'
                          : 'text.primary',
                      textDecoration: isHidden ? 'line-through' : 'none',
                    }}
                  >
                    {title}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontSize: '0.68rem',
                      color: 'text.secondary',
                      display: 'block',
                      fontStyle: isHidden ? 'italic' : 'normal',
                    }}
                  >
                    {isHidden ? t.movementHidden || 'Hidden' : measureSpan}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
                {onToggleMovementVisibility && (
                  <Tooltip
                    title={
                      isHidden
                        ? t.showMovement || 'Show movement'
                        : t.hideMovement || 'Hide movement'
                    }
                    placement="top"
                  >
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleMovementVisibility(mvt.index);
                      }}
                      sx={{
                        p: 0.5,
                        color: isHidden ? 'text.disabled' : 'text.secondary',
                        opacity: isHidden ? 0.9 : isActive ? 0.9 : 0.5,
                        '&:hover': {
                          opacity: 1,
                          color: isHidden ? 'primary.main' : 'text.primary',
                          bgcolor: 'action.hover',
                        },
                      }}
                    >
                      {isHidden ? (
                        <VisibilityOffRounded sx={{ fontSize: 16 }} />
                      ) : (
                        <VisibilityRounded sx={{ fontSize: 16 }} />
                      )}
                    </IconButton>
                  </Tooltip>
                )}

                {isEditMode && onEditMovement && (
                  <Tooltip title={t.editMovement} placement="left">
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditMovement(mvt);
                      }}
                      sx={{
                        p: 0.5,
                        opacity: isActive ? 0.9 : 0.4,
                        '&:hover': { opacity: 1, color: 'primary.main' },
                      }}
                    >
                      <EditRounded sx={{ fontSize: 14 }} />
                    </IconButton>
                  </Tooltip>
                )}
              </Box>
            </Box>
          );
        })}

        {isEditMode && onAddMovement && !isCollapsed && (
          <Button
            size="small"
            startIcon={<AddRounded sx={{ fontSize: 16 }} />}
            onClick={onAddMovement}
            sx={{
              mt: 0.5,
              fontSize: '0.75rem',
              textTransform: 'none',
              borderRadius: '8px',
              color: 'text.secondary',
              py: 0.4,
              '&:hover': { color: 'primary.main', bgcolor: 'action.hover' },
            }}
          >
            {t.addMovement}
          </Button>
        )}
      </Stack>
    </Paper>
  );
}
