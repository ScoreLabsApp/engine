import { Box, Chip } from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, ScoreLayout } from '../../layouts';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { useMusicFont } from '../hooks/useMusicFont';
import { canvasBackingScale, pageTiles } from '../utils/canvasBackingScale';
import { cursorMeasureOf, playbackCursorX, timingIndexAt } from './PlaybackUtils';

export interface StripScoreCue {
  measureIndex: number;
  sectionName: string;
  partIndex?: number;
  color?: string;
}

export interface StripScoreViewProps {
  score: Score;
  currentTime: number;
  isPlaying: boolean;
  audioPlayer?: AudioPlayer | null;
  layoutConfig?: Partial<LayoutConfig>;
  visiblePartIndices?: number[];
  theme?: 'light' | 'dark';
  height?: number | string;
  cues?: StripScoreCue[];
  onSeek?: (timeSec: number) => void;
  showPlayhead?: boolean;
  paddingX?: number;
  paddingY?: number;
  cursorColor?: string;
  /**
   * Size of the music: 1 is the normal staff size, 0.5 half of it. 'fit' picks the size that
   * shows every part at once, within reason. The strip is engraved again at that size, not
   * stretched, so it stays sharp.
   */
  zoom?: number | 'fit';
  /** The size actually used, so a 'fit' can be shown as a percentage. */
  onZoomResolved?: (zoom: number) => void;
}

/** Smallest and largest sizes 'fit' may choose: below this the notes stop being readable. */
export const STRIP_FIT_MIN_ZOOM = 0.4;
export const STRIP_FIT_MAX_ZOOM = 1.25;
const BASE_STAFF_SPACE = 10;

export function StripScoreView({
  score: fullScore,
  currentTime,
  isPlaying,
  audioPlayer,
  layoutConfig,
  visiblePartIndices,
  theme = 'light',
  height = '100%',
  cues = [],
  onSeek,
  showPlayhead = true,
  paddingX = 48,
  paddingY = 32,
  cursorColor = '#22c55e',
  zoom = 1,
  onZoomResolved,
}: StripScoreViewProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const tileCanvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragScrollStartRef = useRef(0);
  const dragStartYRef = useRef(0);
  const dragScrollTopStartRef = useRef(0);
  const userScrolledUntilRef = useRef<number>(0);

  // A strip is one line of music: a cover page has no place on it.
  const score = useMemo(
    () =>
      fullScore.hasCoverPage ? (fullScore.withHasCoverPage(false) as typeof fullScore) : fullScore,
    [fullScore],
  );

  const [containerWidth, setContainerWidth] = useState(800);
  const [containerHeight, setContainerHeight] = useState(0);

  const baseStaffSpace = layoutConfig?.staffLineSpacing || BASE_STAFF_SPACE;
  const layoutAt = useCallback(
    (staffLineSpacing: number) =>
      calculateScoreLayout(
        score,
        {
          ...DEFAULT_LAYOUT_CONFIG,
          ...score.layoutConfig,
          ...layoutConfig,
          stripMode: true,
          pageless: true,
          theme,
          staffLineSpacing,
        },
        visiblePartIndices,
      ),
    [score, layoutConfig, visiblePartIndices, theme],
  );

  // At normal size first: 'fit' measures how tall every part is there, then scales to suit.
  const naturalLayout: ScoreLayout = useMemo(
    () => layoutAt(baseStaffSpace),
    [layoutAt, baseStaffSpace],
  );
  const effectiveZoom = useMemo(() => {
    if (zoom !== 'fit') return zoom;
    const naturalHeight = naturalLayout.pages[0]?.height ?? 0;
    const room = containerHeight - paddingY * 2;
    if (naturalHeight <= 0 || room <= 0) return 1;
    // Rounded so a resize by a pixel doesn't re-engrave the whole strip.
    const fit = Math.floor((room / naturalHeight) * 20) / 20;
    return Math.min(STRIP_FIT_MAX_ZOOM, Math.max(STRIP_FIT_MIN_ZOOM, fit));
  }, [zoom, naturalLayout, containerHeight, paddingY]);
  const staffSpace = baseStaffSpace * effectiveZoom;

  // Compute 1-line continuous strip layout
  const layout: ScoreLayout = useMemo(
    () => (effectiveZoom === 1 ? naturalLayout : layoutAt(staffSpace)),
    [effectiveZoom, naturalLayout, layoutAt, staffSpace],
  );

  const zoomResolvedRef = useRef(onZoomResolved);
  zoomResolvedRef.current = onZoomResolved;
  useEffect(() => {
    zoomResolvedRef.current?.(effectiveZoom);
  }, [effectiveZoom]);

  const page = layout.pages[0];
  const systemLayout = page?.systemLayouts[0];
  const primaryStaff = systemLayout?.staffLayouts[0];
  const measureLayouts = useMemo(() => primaryStaff?.measureLayouts ?? [], [primaryStaff]);
  const tiles = useMemo(
    () => (page ? pageTiles(page.width, page.height, page.systemLayouts) : []),
    [page],
  );

  // Track container width for lookahead anchor calculation
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (entry) {
        setContainerWidth(entry.contentRect.width);
        setContainerHeight(entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const musicFontReady = useMusicFont(layoutConfig?.musicFont);

  // Render score to tiled canvases so long horizontal strips stay under the browser's
  // 32,767 px canvas limit and render at full Retina devicePixelRatio.
  useEffect(() => {
    if (!page) return;

    const rawDpr = window.devicePixelRatio || 1;

    tiles.forEach((tile) => {
      const canvas = tileCanvasRefs.current.get(tile.index);
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = canvasBackingScale(tile.width, tile.height, rawDpr);
      const targetW = Math.round(tile.width * dpr);
      const targetH = Math.round(tile.height * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.translate(-tile.x, -tile.y);
      ctx.clearRect(tile.x, tile.y, tile.width, tile.height);

      const renderer = new ScoreRenderer(ctx, {
        ...layoutConfig,
        stripMode: true,
        pageless: true,
        theme,
        staffLineSpacing: staffSpace,
      });

      renderer.render(score, layout, 0, {
        left: tile.x,
        top: tile.y,
        right: tile.x + tile.width,
        bottom: tile.y + tile.height,
      });
      ctx.restore();
    });
    // Repaint with the engraved glyphs once the music font has arrived.
  }, [score, layout, page, tiles, layoutConfig, theme, musicFontReady, staffSpace]);

  const cursorMeasures = useMemo(
    () =>
      new Map(measureLayouts.map((ml) => [ml.measureIndex, cursorMeasureOf(ml, 0, 0, staffSpace)])),
    [measureLayouts, staffSpace],
  );

  // Where the playhead stands at `time`: on each note as it sounds, 0 before playback has any.
  const playheadXAt = useCallback(
    (time: number): number => {
      const timings = audioPlayer?.getMeasureTimings() ?? [];
      const idx = timingIndexAt(timings, time);
      const measure = idx >= 0 ? cursorMeasures.get(timings[idx].measureIndex) : undefined;
      if (!measure) return 0;

      const next = timings[idx + 1];
      return playbackCursorX(
        measure,
        timings[idx],
        time,
        next && cursorMeasures.get(next.measureIndex),
      );
    },
    [audioPlayer, cursorMeasures],
  );

  // Compute current playhead X on the strip
  const playheadX = useMemo(() => playheadXAt(currentTime), [playheadXAt, currentTime]);

  const playheadRef = useRef<HTMLDivElement>(null);

  // Smooth RAF playback auto-scroll & playhead tracking
  useEffect(() => {
    if (!isPlaying || !audioPlayer) {
      if (playheadRef.current && playheadX > 0) {
        playheadRef.current.style.transform = `translate3d(${playheadX}px, 0, 0)`;
      }
      return;
    }

    let rafId: number;

    const tick = () => {
      const latencyOffset = audioPlayer.getVisualLatencyOffset?.() ?? 0.16;
      const currentX = playheadXAt(Math.max(0, audioPlayer.getCurrentTime() - latencyOffset));

      if (currentX > 0) {
        // Directly update playhead element transform for 60/120fps smoothness
        if (playheadRef.current) {
          playheadRef.current.style.transform = `translate3d(${currentX}px, 0, 0)`;
          playheadRef.current.style.display = 'block';
        }

        // Smoothly scroll container without quantization jumps
        const now = performance.now();

        if (now >= userScrolledUntilRef.current && containerRef.current) {
          const container = containerRef.current;
          const anchorOffset = containerWidth * 0.28;
          const targetScroll = Math.max(0, currentX + paddingX - anchorOffset);
          container.scrollLeft = targetScroll;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, audioPlayer, playheadXAt, containerWidth, paddingX, playheadX]);

  // Handle clicking on the strip to seek
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isDraggingRef.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;

      if (!audioPlayer || measureLayouts.length === 0) return;
      const timings = audioPlayer.getMeasureTimings();

      // Find clicked measure
      for (let i = 0; i < measureLayouts.length; i++) {
        const ml = measureLayouts[i];

        if (clickX >= ml.x && clickX <= ml.x + ml.width) {
          const timing = timings.find((t) => t.measureIndex === ml.measureIndex);

          if (timing) {
            const fraction = ml.width > 0 ? (clickX - ml.x) / ml.width : 0;
            const targetTime = timing.startTime + fraction * timing.duration;
            audioPlayer.seek(targetTime);
            if (playheadRef.current) {
              playheadRef.current.style.transform = `translate3d(${clickX}px, 0, 0)`;
              playheadRef.current.style.display = 'block';
            }
            onSeek?.(targetTime);
          }
          break;
        }
      }
    },
    [audioPlayer, measureLayouts, onSeek],
  );

  // Mouse drag scrubbing
  const handleMouseDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    isDraggingRef.current = false;
    dragStartXRef.current = e.clientX;
    dragStartYRef.current = e.clientY;
    dragScrollStartRef.current = containerRef.current?.scrollLeft || 0;
    dragScrollTopStartRef.current = containerRef.current?.scrollTop || 0;

    const handlePointerMove = (moveEvt: PointerEvent) => {
      const delta = moveEvt.clientX - dragStartXRef.current;
      const deltaY = moveEvt.clientY - dragStartYRef.current;

      // Either way: along the music, or up and down to the parts below.
      if (isDraggingRef.current || Math.abs(delta) > 4 || Math.abs(deltaY) > 4) {
        isDraggingRef.current = true;
        userScrolledUntilRef.current = performance.now() + 2500;
        if (containerRef.current) {
          containerRef.current.scrollLeft = dragScrollStartRef.current - delta;
          containerRef.current.scrollTop = dragScrollTopStartRef.current - deltaY;
        }
      }
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const canvasStyleWidth = page ? `${page.width}px` : '100%';
  const canvasStyleHeight = page ? `${page.height}px` : '100%';

  return (
    <Box
      ref={containerRef}
      onPointerDown={handleMouseDown}
      sx={{
        width: '100%',
        height,
        overflowX: 'auto',
        overflowY: 'auto',
        position: 'relative',
        bgcolor: theme === 'dark' ? '#0f172a' : '#f8fafc',
        borderTop: '1px solid',
        borderColor: theme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)',
        cursor: 'grab',
        '&:active': { cursor: 'grabbing' },
        scrollbarWidth: 'thin',
        '&::-webkit-scrollbar': { height: 6, width: 6 },
        '&::-webkit-scrollbar-thumb': {
          bgcolor: theme === 'dark' ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.2)',
          borderRadius: 3,
        },
      }}
    >
      <Box
        sx={{
          display: 'inline-flex',
          minWidth: '100%',
          minHeight: '100%',
          alignItems: 'center',
          justifyContent: 'flex-start',
          boxSizing: 'border-box',
          px: `${paddingX}px`,
          py: `${paddingY}px`,
        }}
      >
        <Box
          onClick={handleCanvasClick}
          sx={{
            position: 'relative',
            flexShrink: 0,
            my: 'auto',
            width: canvasStyleWidth,
            height: canvasStyleHeight,
            borderRadius: '4px',
            boxShadow:
              theme === 'dark'
                ? '0 4px 20px rgba(0,0,0,0.5)'
                : '0 4px 20px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          {tiles.map((tile) => (
            <canvas
              key={tile.index}
              ref={(el) => {
                if (el) tileCanvasRefs.current.set(tile.index, el);
                else tileCanvasRefs.current.delete(tile.index);
              }}
              style={{
                position: 'absolute',
                left: `${tile.x}px`,
                top: `${tile.y}px`,
                display: 'block',
                width: `${tile.width}px`,
                height: `${tile.height}px`,
                pointerEvents: 'none',
              }}
            />
          ))}

          {/* Section Cue Badges */}
          {cues.map((cue) => {
            const ml = measureLayouts[cue.measureIndex];
            if (!ml) return null;
            return (
              <Chip
                key={`${cue.measureIndex}-${cue.sectionName}`}
                size="small"
                label={`⚡ CUE ${cue.sectionName}`}
                sx={{
                  position: 'absolute',
                  left: ml.x,
                  top: 4,
                  bgcolor: cue.color || '#f59e0b',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 10,
                  height: 20,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                  animation: 'pulse 1.5s infinite',
                  pointerEvents: 'none',
                }}
              />
            );
          })}

          {/* Playhead sweep line (GPU accelerated transform) */}
          {showPlayhead && (
            <Box
              ref={playheadRef}
              sx={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: 3,
                transform: `translate3d(${playheadX}px, 0, 0)`,
                willChange: 'transform',
                bgcolor: cursorColor,
                boxShadow: `0 0 10px ${cursorColor}, 0 0 4px #4ade80`,
                pointerEvents: 'none',
                zIndex: 10,
                display: playheadX > 0 || isPlaying ? 'block' : 'none',
              }}
            >
              {/* Playhead top triangle handle */}
              <Box
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: -5,
                  width: 0,
                  height: 0,
                  borderLeft: '6px solid transparent',
                  borderRight: '6px solid transparent',
                  borderTop: `8px solid ${cursorColor}`,
                }}
              />
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
