import {
  AutoAwesome,
  Check,
  Description,
  FolderOpen,
  Info,
  LibraryMusic,
  MenuBook,
  MusicNote,
  Refresh,
  SwapVert,
  ViewStream,
  ZoomIn,
  ZoomOut,
} from '@mui/icons-material';
import {
  KeyboardArrowDown as ChevronDown,
  AutoAwesome as SimplifiedIcon,
} from '@mui/icons-material';
import {
  AppBar,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
} from '@mui/material';
import { SxProps, Theme } from '@mui/material';
import { Piano as PianoIcon, Settings as SettingsIcon } from 'lucide-react';
import React, { useRef, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { PedalIcon } from './Toolbar/ToolbarIcons';
import {
  DROPDOWN_MENU_ITEM_SX as menuItemSx,
  DROPDOWN_MENU_PAPER_PROPS as menuPaperProps,
} from './Toolbar/ToolbarStyles';

export interface MenuBarProps {
  onOpenFile: (file: File) => void;
  onOpenChordSheet?: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onTranspose: () => void;
  onAbout: () => void;
  onShortcuts: () => void;
  onPageSetup?: () => void;
  onScoreLayout?: () => void;
  onInstruments?: () => void;
  onKeySignature?: () => void;
  onTimeSignature?: () => void;
  onClef?: () => void;
  onTempo?: () => void;
  onLoadSATBTemplate?: () => void;
  viewMode?: 'flow' | 'paginated' | 'performance' | 'piano-roll' | 'strip' | 'scroll' | 'maestro';
  onViewModeChange?: (
    mode: 'flow' | 'paginated' | 'performance' | 'piano-roll' | 'strip' | 'scroll' | 'maestro',
  ) => void;
  workspaceType?: 'PERSONAL' | 'SCHOOL';
  scoreType?: 'classic' | 'chordChart' | 'kids';
  isConcertPitch?: boolean;
  onToggleConcertPitch?: () => void;
  onOpenPedalSettings?: () => void;
  onToggleConductorStage?: () => void;
  isConductorStage?: boolean;
  sx?: SxProps<Theme>;
}

export function MenuBar({
  onOpenFile,
  onOpenChordSheet,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onTranspose,
  onShortcuts,
  onAbout,
  onKeySignature,
  onTimeSignature,
  onClef,
  onTempo,
  onPageSetup: _onPageSetup,
  onScoreLayout,
  onInstruments,
  onLoadSATBTemplate,
  viewMode = 'paginated',
  onViewModeChange,
  workspaceType,
  scoreType = 'classic',
  isConcertPitch,
  onToggleConcertPitch,
  onOpenPedalSettings,
  onToggleConductorStage,
  isConductorStage: _isConductorStage,
  sx,
}: MenuBarProps) {
  const { t } = useTranslation();
  const { simplifiedMode, toggleSimplifiedMode } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [fileAnchor, setFileAnchor] = useState<null | HTMLElement>(null);
  const [editAnchor, setEditAnchor] = useState<null | HTMLElement>(null);
  const [measureAnchor, setMeasureAnchor] = useState<null | HTMLElement>(null);
  const [scoreAnchor, setScoreAnchor] = useState<null | HTMLElement>(null);
  const [viewAnchor, setViewAnchor] = useState<null | HTMLElement>(null);
  const [helpAnchor, setHelpAnchor] = useState<null | HTMLElement>(null);
  const [viewModeAnchor, setViewModeAnchor] = useState<null | HTMLElement>(null);

  const handleFileClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setFileAnchor(event.currentTarget);
  };

  const handleOpenClick = () => {
    setFileAnchor(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (file) {
      onOpenFile(file);
    }
    event.target.value = '';
  };

  return (
    <>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".xml,.musicxml,.mxl,.gp"
        style={{ display: 'none' }}
      />
      <input
        type="file"
        ref={pdfInputRef}
        accept=".pdf"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];

          if (file) {
            window.dispatchEvent(new CustomEvent('import-pdf-v2-selected', { detail: { file } }));
          }
        }}
      />
      <AppBar
        position="static"
        color="default"
        elevation={1}
        sx={{
          bgcolor: 'background.paper',
          borderBottom: '1px solid',
          borderColor: 'divider',
          ...sx,
        }}
      >
        <Toolbar variant="dense" sx={{ minHeight: 40 }}>
          {/* File Menu */}
          <Button color="inherit" onClick={handleFileClick} sx={{ textTransform: 'none' }}>
            {t.file}
          </Button>
          <Menu
            anchorEl={fileAnchor}
            open={Boolean(fileAnchor)}
            onClose={() => setFileAnchor(null)}
            PaperProps={menuPaperProps}
          >
            <MenuItem onClick={handleOpenClick} sx={menuItemSx}>
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <FolderOpen fontSize="small" />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.openMusicXML}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘O
              </Typography>
            </MenuItem>
            <MenuItem
              onClick={() => {
                setFileAnchor(null);
                pdfInputRef.current?.click();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <AutoAwesome fontSize="small" sx={{ color: '#33a854' }} />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.importPDF}
              </ListItemText>
            </MenuItem>

            <MenuItem
              onClick={() => {
                setFileAnchor(null);
                onOpenChordSheet?.();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <LibraryMusic fontSize="small" sx={{ color: '#33a854' }} />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.chordSheetTitle}
              </ListItemText>
            </MenuItem>

            {scoreType !== 'chordChart' && (
              <MenuItem
                onClick={() => {
                  setFileAnchor(null);
                  onLoadSATBTemplate?.();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <AutoAwesome fontSize="small" />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.loadSATBTemplate}
                </ListItemText>
              </MenuItem>
            )}
          </Menu>

          {/* Edit Menu */}
          <Button
            color="inherit"
            onClick={(e) => setEditAnchor(e.currentTarget)}
            sx={{ textTransform: 'none' }}
          >
            {t.edit}
          </Button>
          <Menu
            anchorEl={editAnchor}
            open={Boolean(editAnchor)}
            onClose={() => setEditAnchor(null)}
            PaperProps={menuPaperProps}
          >
            <MenuItem
              onClick={() => {
                setEditAnchor(null);
                onTranspose();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <MusicNote fontSize="small" />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.transpose}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘T
              </Typography>
            </MenuItem>
            <Divider sx={{ my: 0.5 }} />
            <MenuItem
              onClick={() => {
                setEditAnchor(null);
                onShortcuts();
              }}
              sx={menuItemSx}
            >
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.keyboardShortcuts}
              </ListItemText>
            </MenuItem>
            {onOpenPedalSettings && (
              <MenuItem
                onClick={() => {
                  setEditAnchor(null);
                  onOpenPedalSettings();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <PedalIcon sx={{ fontSize: 18 }} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.pedalSettings || 'Page-Turner & Foot Pedals'}
                </ListItemText>
              </MenuItem>
            )}
          </Menu>

          {/* Measure Menu */}
          <Button
            color="inherit"
            onClick={(e) => setMeasureAnchor(e.currentTarget)}
            sx={{ textTransform: 'none' }}
          >
            {t.measure}
          </Button>
          <Menu
            anchorEl={measureAnchor}
            open={Boolean(measureAnchor)}
            onClose={() => setMeasureAnchor(null)}
            PaperProps={menuPaperProps}
          >
            <MenuItem
              onClick={() => {
                setMeasureAnchor(null);
                onKeySignature?.();
              }}
              sx={menuItemSx}
            >
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.keySignature}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘K
              </Typography>
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMeasureAnchor(null);
                onTimeSignature?.();
              }}
              sx={menuItemSx}
            >
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.timeSignature}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘M
              </Typography>
            </MenuItem>
            {scoreType !== 'chordChart' && (
              <MenuItem
                onClick={() => {
                  setMeasureAnchor(null);
                  onClef?.();
                }}
                sx={menuItemSx}
              >
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.clef}
                </ListItemText>
                <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                  ⌘L
                </Typography>
              </MenuItem>
            )}
            <Divider sx={{ my: 0.5 }} />
            <MenuItem
              onClick={() => {
                setMeasureAnchor(null);
                onTempo?.();
              }}
              sx={menuItemSx}
            >
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.tempo}
              </ListItemText>
            </MenuItem>
          </Menu>

          {/* Score Menu */}
          <Button
            color="inherit"
            onClick={(e) => setScoreAnchor(e.currentTarget)}
            sx={{ textTransform: 'none' }}
          >
            {t.score || 'Score'}
          </Button>
          <Menu
            anchorEl={scoreAnchor}
            open={Boolean(scoreAnchor)}
            onClose={() => setScoreAnchor(null)}
            PaperProps={menuPaperProps}
          >
            {onScoreLayout && (
              <MenuItem
                onClick={() => {
                  setScoreAnchor(null);
                  onScoreLayout();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <SettingsIcon size={18} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.scoreLayout}
                </ListItemText>
              </MenuItem>
            )}
            {onInstruments && scoreType !== 'chordChart' && (
              <MenuItem
                onClick={() => {
                  setScoreAnchor(null);
                  onInstruments();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <PianoIcon size={18} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.instruments}
                </ListItemText>
              </MenuItem>
            )}
            {onToggleConcertPitch && scoreType !== 'chordChart' && (
              <MenuItem
                onClick={() => {
                  setScoreAnchor(null);
                  onToggleConcertPitch();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <MusicNote fontSize="small" color={isConcertPitch ? 'primary' : 'inherit'} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.concertPitch || 'Concert Pitch'}
                </ListItemText>
                {isConcertPitch && <Check fontSize="small" sx={{ color: 'primary.main', ml: 1 }} />}
              </MenuItem>
            )}
          </Menu>

          <Divider orientation="vertical" flexItem sx={{ mx: 1, my: 1 }} />

          {/* View Mode Dropdown */}
          <Button
            color="inherit"
            onClick={(e) => setViewModeAnchor(e.currentTarget)}
            startIcon={<MenuBook fontSize="small" sx={{ color: 'inherit' }} />}
            endIcon={<ChevronDown fontSize="small" sx={{ opacity: 0.5 }} />}
            sx={{
              textTransform: 'none',
              fontWeight: viewMode === 'performance' ? 700 : 500,
              fontSize: '0.8125rem',
              color: 'text.primary',
              bgcolor: 'transparent',
              '&:hover': {
                bgcolor: 'rgba(0,0,0,0.04)',
              },
              px: 1.5,
              borderRadius: '6px',
            }}
          >
            {viewMode === 'performance'
              ? t.performanceView
              : viewMode === 'paginated'
                ? t.pageView
                : viewMode === 'piano-roll'
                  ? `🎹 ${t.pianoRollView}`
                  : viewMode === 'strip'
                    ? t.stripView || 'Horizontal Strip'
                    : viewMode === 'scroll'
                      ? t.scrollView || 'Scroll View'
                      : viewMode === 'maestro'
                        ? t.conductorStage || 'Conductor Stage'
                        : t.flowView}
          </Button>
          <Menu
            anchorEl={viewModeAnchor}
            open={Boolean(viewModeAnchor)}
            onClose={() => setViewModeAnchor(null)}
            PaperProps={menuPaperProps}
          >
            <MenuItem
              onClick={() => {
                onViewModeChange?.('flow');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'flow'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <ViewStream fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t.flowView}
                secondary={t.flowViewDesc}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                onViewModeChange?.('paginated');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'paginated'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <Description fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t.pageView}
                secondary={t.pageViewDesc}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                onViewModeChange?.('performance');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'performance'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <MenuBook fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t.performanceView}
                secondary={t.performanceViewDesc}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                onViewModeChange?.('strip');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'strip'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <ViewStream fontSize="small" sx={{ transform: 'rotate(-90deg)' }} />
              </ListItemIcon>
              <ListItemText
                primary={t.stripView || 'Horizontal Strip View'}
                secondary={t.stripViewDesc || 'Single continuously scrolling line'}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                onViewModeChange?.('scroll');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'scroll'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <SwapVert fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t.scrollView || 'Scroll View'}
                secondary={t.scrollViewDesc || 'One endless page, the width of the paper'}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                onViewModeChange?.('piano-roll');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'piano-roll'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <span style={{ fontSize: 16 }}>🎹</span>
              </ListItemIcon>
              <ListItemText
                primary={t.pianoRollView}
                secondary={t.pianoRollViewDesc}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                onViewModeChange?.('maestro');
                setViewModeAnchor(null);
              }}
              selected={viewMode === 'maestro'}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: '#f59e0b', minWidth: 'auto' }}>
                <AutoAwesome fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t.conductorStage || 'Conductor Stage'}
                secondary={t.conductorStageDesc || 'Interactive 3D conductor stage'}
                primaryTypographyProps={{ variant: 'body2', fontWeight: 500, color: '#f59e0b' }}
                secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
              />
            </MenuItem>
          </Menu>

          {/* View Menu */}
          <Button
            color="inherit"
            onClick={(e) => setViewAnchor(e.currentTarget)}
            sx={{ textTransform: 'none' }}
          >
            {t.view}
          </Button>
          <Menu
            anchorEl={viewAnchor}
            open={Boolean(viewAnchor)}
            onClose={() => setViewAnchor(null)}
            PaperProps={menuPaperProps}
          >
            <MenuItem
              onClick={() => {
                setViewAnchor(null);
                onZoomIn();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <ZoomIn fontSize="small" />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.zoomIn}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘+
              </Typography>
            </MenuItem>
            <MenuItem
              onClick={() => {
                setViewAnchor(null);
                onZoomOut();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <ZoomOut fontSize="small" />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.zoomOut}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘-
              </Typography>
            </MenuItem>
            <Divider sx={{ my: 0.5 }} />
            <MenuItem
              onClick={() => {
                setViewAnchor(null);
                onResetZoom();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <Refresh fontSize="small" />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.resetView}
              </ListItemText>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 2 }}>
                ⌘0
              </Typography>
            </MenuItem>
            {onScoreLayout && [
              <Divider key="score-layout-divider" sx={{ my: 0.5 }} />,
              <MenuItem
                key="score-layout-item"
                onClick={() => {
                  setViewAnchor(null);
                  onScoreLayout();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <SettingsIcon size={18} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.scoreLayout}
                </ListItemText>
              </MenuItem>,
            ]}
            {onInstruments && scoreType !== 'chordChart' && (
              <MenuItem
                onClick={() => {
                  setViewAnchor(null);
                  onInstruments();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <PianoIcon size={18} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                  {t.instruments}
                </ListItemText>
              </MenuItem>
            )}
            {onToggleConductorStage && (
              <MenuItem
                onClick={() => {
                  setViewAnchor(null);
                  onToggleConductorStage();
                }}
                sx={menuItemSx}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                  <AutoAwesome fontSize="small" sx={{ color: '#f59e0b' }} />
                </ListItemIcon>
                <ListItemText
                  primary={t.conductorStage || 'Conductor Stage'}
                  secondary={t.conductorStageDesc || 'Interactive orchestra & gaming experience'}
                  primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                  secondaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }}
                />
              </MenuItem>
            )}
            {workspaceType === 'SCHOOL' &&
              scoreType !== 'chordChart' && [
                <Divider key="simplified-mode-divider" sx={{ my: 0.5 }} />,
                <MenuItem
                  key="simplified-mode-item"
                  onClick={() => {
                    setViewAnchor(null);
                    toggleSimplifiedMode();
                  }}
                  sx={menuItemSx}
                >
                  <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                    <SimplifiedIcon
                      fontSize="small"
                      color={simplifiedMode ? 'primary' : 'inherit'}
                    />
                  </ListItemIcon>
                  <ListItemText
                    primaryTypographyProps={{
                      variant: 'body2',
                      fontWeight: 500,
                      color: simplifiedMode ? 'primary.main' : 'inherit',
                    }}
                  >
                    {simplifiedMode ? 'Disable Simplified Studio' : 'Enable Simplified Studio'}
                  </ListItemText>
                </MenuItem>,
              ]}
          </Menu>

          {/* Help Menu */}
          <Button
            color="inherit"
            onClick={(e) => setHelpAnchor(e.currentTarget)}
            sx={{ textTransform: 'none' }}
          >
            {t.help}
          </Button>
          <Menu
            anchorEl={helpAnchor}
            open={Boolean(helpAnchor)}
            onClose={() => setHelpAnchor(null)}
            PaperProps={menuPaperProps}
          >
            <MenuItem
              onClick={() => {
                setHelpAnchor(null);
                onAbout();
              }}
              sx={menuItemSx}
            >
              <ListItemIcon sx={{ color: 'inherit', minWidth: 'auto' }}>
                <Info fontSize="small" />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}>
                {t.aboutScoreLabs}
              </ListItemText>
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>
    </>
  );
}
