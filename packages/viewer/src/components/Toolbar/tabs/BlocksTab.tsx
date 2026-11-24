import { Box, Chip, InputAdornment, TextField, Tooltip, Typography } from '@mui/material';
import React, { useCallback, useMemo, useRef, useState } from 'react';

import type { MusicBlock } from '../../../../../core/src/types/MusicBlock.js';
import { useTranslation } from '../../../contexts/LanguageContext';
import { KIDS_MUSIC_BLOCKS } from '../../../data/kidsMusicBlocks';
import { fillTemplate, kidsBlockDescription, kidsBlockTitle } from '../../../utils/kidsBlockText';
import type { NoteInputToolbarProps } from '../NoteInputToolbarProps.js';

// ─── Category metadata ─────────────────────────────────────────────────────

type CategoryLabelKey =
  | 'blockCategoryMelody'
  | 'blockCategoryRhythm'
  | 'blockCategoryChords'
  | 'blockCategoryFx'
  | 'blockCategorySpecial';

const CATEGORY_META: Record<string, { labelKey: CategoryLabelKey; emoji: string; color: string }> =
  {
    melody: { labelKey: 'blockCategoryMelody', emoji: '🎵', color: '#4A90D9' },
    rhythm: { labelKey: 'blockCategoryRhythm', emoji: '🥁', color: '#F5A623' },
    chord: { labelKey: 'blockCategoryChords', emoji: '🎸', color: '#7ED321' },
    fx: { labelKey: 'blockCategoryFx', emoji: '✨', color: '#BD10E0' },
    special: { labelKey: 'blockCategorySpecial', emoji: '⭐', color: '#D0021B' },
  };

const CATEGORIES = Object.keys(CATEGORY_META);

// ─── Component ─────────────────────────────────────────────────────────────

export interface BlocksTabProps extends NoteInputToolbarProps {
  orientation: 'horizontal' | 'vertical';
}

export const BlocksTab: React.FC<BlocksTabProps> = ({ onInsertBlock }) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // ── Insert block on double-click ──
  const handleDoubleClick = useCallback(
    (block: MusicBlock) => {
      onInsertBlock?.(block);
    },
    [onInsertBlock],
  );

  // ── Drag start (HTML5 + pointer-based for iPad) ──
  const handleDragStart = useCallback((e: React.DragEvent<HTMLDivElement>, blockId: string) => {
    e.dataTransfer.setData('application/scorelabs-block-id', blockId);
    setDraggingId(blockId);
  }, []);

  const handleDragEnd = useCallback(() => {
    setDraggingId(null);
  }, []);

  // ── Filter ──
  const filteredBlocks = KIDS_MUSIC_BLOCKS.filter((b) => {
    if (activeCategory && b.category !== activeCategory) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        b.title.toLowerCase().includes(q) ||
        kidsBlockTitle(t, b.id, b.title).toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        (b.description ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // ── Group by category for rendering ──
  const grouped: Record<string, MusicBlock[]> = {};

  for (const b of filteredBlocks) {
    if (!grouped[b.category]) grouped[b.category] = [];
    grouped[b.category].push(b);
  }

  // ── Render ──
  return (
    <Box
      ref={containerRef}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
        p: 1,
        gap: 1,
        // Bottom sheet styling at narrow viewports (<768px)
        '@media (max-width: 767px)': {
          maxHeight: '45vh',
          borderRadius: '16px 16px 0 0',
          boxShadow: '0 -4px 20px rgba(0,0,0,0.15)',
        },
      }}
    >
      {/* Search + category filter row */}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder={t.blocksSearchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          InputProps={{
            startAdornment: <InputAdornment position="start">🔍</InputAdornment>,
          }}
          sx={{ flex: 1, minWidth: 120, fontSize: 13 }}
        />
        {CATEGORIES.map((cat) => {
          const meta = CATEGORY_META[cat];
          const active = activeCategory === cat;
          return (
            <Chip
              key={cat}
              label={`${meta.emoji} ${t[meta.labelKey]}`}
              size="small"
              onClick={() => setActiveCategory(active ? null : cat)}
              sx={{
                backgroundColor: active ? meta.color : undefined,
                color: active ? '#fff' : undefined,
                fontWeight: active ? 700 : 400,
                transition: 'all 0.15s',
              }}
            />
          );
        })}
      </Box>

      {/* Block grid */}
      <Box
        sx={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        {CATEGORIES.filter((cat) => grouped[cat]?.length).map((cat) => {
          const meta = CATEGORY_META[cat];
          return (
            <Box key={cat}>
              <Typography
                variant="overline"
                sx={{ fontSize: 10, color: 'text.secondary', px: 0.5 }}
              >
                {meta.emoji} {t[meta.labelKey]}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                  gap: 0.75,
                  mt: 0.25,
                }}
              >
                {grouped[cat].map((block) => (
                  <BlockCard
                    key={block.id}
                    block={block}
                    isDragging={draggingId === block.id}
                    onDoubleClick={() => handleDoubleClick(block)}
                    onDragStart={(e) => handleDragStart(e, block.id)}
                    onDragEnd={handleDragEnd}
                  />
                ))}
              </Box>
            </Box>
          );
        })}

        {filteredBlocks.length === 0 && (
          <Typography variant="body2" sx={{ color: 'text.secondary', p: 2, textAlign: 'center' }}>
            {t.blocksNoResults}
          </Typography>
        )}
      </Box>

      {/* Footer hint */}
      <Typography
        variant="caption"
        sx={{ color: 'text.disabled', textAlign: 'center', fontSize: 10 }}
      >
        {t.blocksInsertHint}
      </Typography>
    </Box>
  );
};

// ─── StaffLinePreview sub-component ─────────────────────────────────────────

interface StaffLinePreviewProps {
  block: MusicBlock;
  meta: { color: string; emoji: string };
}

const StaffLinePreview: React.FC<StaffLinePreviewProps> = ({ block, meta }) => {
  // Parse note items from json_data or measures if present
  const notes = useMemo(() => {
    const rawMeasures = (block as unknown as { measures?: unknown }).measures;
    if (!rawMeasures || !Array.isArray(rawMeasures)) return [];
    const measure = rawMeasures[0] as {
      voices?: { notes?: { pitch?: string; duration?: string; isRest?: boolean }[] }[][];
    };
    if (!measure?.voices?.[0]) return [];

    const items: {
      pitch?: string;
      duration: string;
      isRest: boolean;
      yPct: number;
      xPct: number;
    }[] = [];
    const voiceNotes = measure.voices[0];

    voiceNotes.forEach((ns, i) => {
      const n = ns.notes?.[0];
      if (!n) return;
      const isRest = !!n.isRest;
      const pitchStr =
        typeof n.pitch === 'string'
          ? n.pitch
          : (n.pitch as unknown as { midiNumber?: number })?.midiNumber
            ? String((n.pitch as unknown as { midiNumber: number }).midiNumber)
            : 'C4';

      // Calculate Y position percentage on 5-staff lines (C4 = middle line, E4 = top, A3 = bottom)
      let midi = 60; // C4

      if (typeof n.pitch === 'string') {
        const match = n.pitch.match(/^([A-Ga-g][#b]?)(-?\d+)$/);

        if (match) {
          const noteNames: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
          const step = noteNames[match[1].toLowerCase().replace('#', '').replace('b', '')] ?? 0;
          const oct = parseInt(match[2], 10);
          midi = (oct + 1) * 12 + step;
        }
      } else if (typeof n.pitch === 'object' && n.pitch !== null && 'midiNumber' in n.pitch) {
        midi = Number((n.pitch as { midiNumber: number }).midiNumber);
      }

      // Map MIDI 55 (G3) to 72 (C5) onto 5 staff lines (Y: 15% to 85%)
      const yPct = Math.max(15, Math.min(85, 85 - ((midi - 55) / 17) * 70));
      const xPct = 15 + (i / Math.max(voiceNotes.length - 1, 1)) * 70;

      items.push({
        pitch: pitchStr,
        duration: String(n.duration || 'quarter'),
        isRest,
        yPct,
        xPct,
      });
    });

    return items;
  }, [block]);

  return (
    <Box
      sx={{
        width: '100%',
        height: 52,
        position: 'relative',
        bgcolor: 'rgba(255, 255, 255, 0.45)',
        borderRadius: '6px',
        overflow: 'hidden',
        my: 0.75,
        border: '1px solid rgba(0, 0, 0, 0.08)',
      }}
    >
      {/* 5 Staff Lines */}
      {[20, 35, 50, 65, 80].map((top) => (
        <Box
          key={top}
          sx={{
            position: 'absolute',
            top: `${top}%`,
            left: 0,
            right: 0,
            height: '1px',
            bgcolor: 'rgba(0, 0, 0, 0.22)',
          }}
        />
      ))}

      {/* Clef Indicator */}
      <Typography
        sx={{
          position: 'absolute',
          left: 4,
          top: '50%',
          transform: 'translateY(-55%)',
          fontSize: 22,
          color: meta.color,
          opacity: 0.8,
          fontFamily: 'serif',
          userSelect: 'none',
        }}
      >
        🎼
      </Typography>

      {/* Rendered Notes & Rests */}
      {notes.map(
        (
          n: { pitch?: string; duration: string; isRest: boolean; yPct: number; xPct: number },
          idx: number,
        ) => (
          <Box
            key={idx}
            sx={{
              position: 'absolute',
              left: `${n.xPct}%`,
              top: `${n.yPct}%`,
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {n.isRest ? (
              /* Rest symbol */
              <Typography sx={{ fontSize: 13, fontWeight: 900, color: '#444', lineHeight: 1 }}>
                𝄽
              </Typography>
            ) : (
              /* Notehead & Stem */
              <Box sx={{ position: 'relative' }}>
                {/* Notehead */}
                <Box
                  sx={{
                    width: 9,
                    height: 6.5,
                    borderRadius: '50%',
                    bgcolor: '#111',
                    transform: 'rotate(-25deg)',
                  }}
                />
                {/* Stem (quarter/eighth notes) */}
                {n.duration !== 'whole' && (
                  <Box
                    sx={{
                      position: 'absolute',
                      right: 0.5,
                      bottom: 3,
                      width: 1.5,
                      height: 16,
                      bgcolor: '#111',
                    }}
                  />
                )}
              </Box>
            )}
          </Box>
        ),
      )}

      {/* Fallback pattern if notes array empty */}
      {notes.length === 0 && (
        <Box
          sx={{
            display: 'flex',
            justify: 'space-around',
            alignItems: 'center',
            height: '100%',
            px: 3,
          }}
        >
          {[30, 50, 40, 60].map((y, i) => (
            <Box
              key={i}
              sx={{
                width: 7,
                height: 5,
                borderRadius: '50%',
                bgcolor: '#333',
                transform: `translateY(${y - 45}%) rotate(-20deg)`,
              }}
            />
          ))}
        </Box>
      )}
    </Box>
  );
};

// ─── BlockCard sub-component ───────────────────────────────────────────────

interface BlockCardProps {
  block: MusicBlock;
  isDragging: boolean;
  onDoubleClick: () => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

const BlockCard: React.FC<BlockCardProps> = ({
  block,
  isDragging,
  onDoubleClick,
  onDragStart,
  onDragEnd,
}) => {
  const { t } = useTranslation();
  const meta = CATEGORY_META[block.category] ?? {
    color: '#888',
    emoji: '🎵',
  };

  return (
    <Tooltip
      title={
        kidsBlockDescription(t, block.id, block.description) ??
        kidsBlockTitle(t, block.id, block.title)
      }
      placement="top"
      arrow
    >
      <Box
        draggable
        onDoubleClick={onDoubleClick}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') {
            (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
          }
        }}
        sx={{
          borderRadius: 2.5,
          border: '2px solid',
          borderColor: isDragging ? meta.color : `${meta.color}AA`,
          backgroundColor: `${meta.color}15`,
          boxShadow: `0 4px 10px ${meta.color}25`,
          cursor: 'grab',
          userSelect: 'none',
          touchAction: 'manipulation',
          p: 1.25,
          minHeight: 110,
          minWidth: 120,
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transition: 'all 0.18s ease-in-out',
          '&:hover': {
            borderColor: meta.color,
            backgroundColor: `${meta.color}30`,
            boxShadow: `0 6px 16px ${meta.color}40`,
            transform: 'translateY(-2px) scale(1.02)',
          },
          '&:active': {
            cursor: 'grabbing',
          },
        }}
      >
        {/* Lego Brick Snap Studs (Top Header) */}
        <Box
          sx={{
            position: 'absolute',
            top: -6,
            left: 12,
            right: 12,
            display: 'flex',
            justify: 'space-around',
            zIndex: 2,
          }}
        >
          {[0, 1, 2].map((idx) => (
            <Box
              key={idx}
              sx={{
                width: 14,
                height: 6,
                borderRadius: '3px 3px 0 0',
                bgcolor: meta.color,
                boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.6)',
              }}
            />
          ))}
        </Box>

        {/* Title Header */}
        <Box
          sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5 }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight: 800,
              fontSize: 11.5,
              color: 'text.primary',
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {meta.emoji} {kidsBlockTitle(t, block.id, block.title)}
          </Typography>
          <Chip
            label={block.timeSignature}
            size="small"
            sx={{
              height: 16,
              fontSize: 9,
              fontWeight: 800,
              bgcolor: meta.color,
              color: '#fff',
              px: 0.5,
            }}
          />
        </Box>

        {/* Staff Lines & Note Visualizer */}
        <StaffLinePreview block={block} meta={meta} />

        {/* Footer Meta */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography
            variant="caption"
            sx={{ fontSize: 9.5, fontWeight: 700, color: 'text.secondary' }}
          >
            {fillTemplate(t.blockKeyLabel, { key: block.key })}
          </Typography>
          <Typography variant="caption" sx={{ fontSize: 9, opacity: 0.7 }}>
            {fillTemplate(t.blockMeasuresLabel, {
              range: block.category === 'melody' ? '1–2' : '1',
            })}
          </Typography>
        </Box>
      </Box>
    </Tooltip>
  );
};
