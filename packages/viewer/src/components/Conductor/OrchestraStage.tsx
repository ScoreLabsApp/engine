import { CenterFocusStrong } from '@mui/icons-material';
import { Box, Button, CircularProgress, useMediaQuery } from '@mui/material';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import type { StagePosition } from '../../../models';
import { useTranslation } from '../../contexts/LanguageContext';
import { OrchestraStageFlat, OrchestraStageProps } from './OrchestraStageFlat';
import type { StageView } from './conductorPrefs';
import { OrchestraSection, mapScoreToSections } from './orchestraMapping';
import type { OrchestraScene, SeatChange } from './stage3d/OrchestraScene';
import { BowStroke, planBowing } from './stage3d/bowing';
import { loadOrchestraScene } from './stage3d/loadScene';
import { useActivePartIndices } from './useActivePartIndices';
import { DEFAULT_VENUE, VenueId } from './venues';
import { supportsWebGL } from './webgl';

export type { OrchestraSection, OrchestraStageProps, SeatChange };

export interface OrchestraStageViewProps extends OrchestraStageProps {
  /** Which stage to show; 3D falls back to 2D on its own when WebGL can't run it. */
  view?: StageView;
  /** 3D turned out not to work here (no WebGL, or the GPU dropped the context). */
  on3DUnavailable?: () => void;
  /** Seats arranged by hand, by part id (3D only). */
  stagePositions?: Record<string, StagePosition>;
  /** Looking down on the stage to drag musicians to new seats (3D only). */
  arranging?: boolean;
  /** A section was dropped (or nudged) on a new seat. */
  onSeatChange?: (change: SeatChange) => void;
  /** The hall round the stage (3D only). */
  venue?: VenueId;
}

interface Stage3DProps extends OrchestraStageProps {
  onUnavailable: () => void;
  stagePositions?: Record<string, StagePosition>;
  arranging: boolean;
  onSeatChange?: (change: SeatChange) => void;
  venue: VenueId;
}

const NO_POSITIONS: Record<string, StagePosition> = {};
/** Arrow-key step when arranging, in metres; Shift moves a whole metre. */
const NUDGE = 0.25;
const NO_VOLUMES: Record<string, number> = {};
/** A press that moves further than this is a look round the hall, not a tap. */
const LOOK_THRESHOLD_PX = 6;
/** How far the picture trails the sound, as in the score's playback cursor. */
const VISUAL_LATENCY_SEC = 0.1;

/**
 * The orchestra seen from the podium, in 3D or on the flat 2D stage. three.js loads on demand,
 * so the editor doesn't pay for it.
 */
export function OrchestraStage({
  view = '3d',
  on3DUnavailable,
  stagePositions,
  arranging = false,
  onSeatChange,
  venue = DEFAULT_VENUE,
  ...props
}: OrchestraStageViewProps): React.JSX.Element {
  const [available, setAvailable] = useState(supportsWebGL);
  const unavailableRef = useRef(on3DUnavailable);
  unavailableRef.current = on3DUnavailable;

  useEffect(() => {
    if (!available) unavailableRef.current?.();
  }, [available]);

  if (view === '2d' || !available) return <OrchestraStageFlat {...props} />;
  return (
    <OrchestraStage3D
      {...props}
      stagePositions={stagePositions}
      arranging={arranging}
      onSeatChange={onSeatChange}
      venue={venue}
      onUnavailable={() => setAvailable(false)}
    />
  );
}

function OrchestraStage3D({
  score,
  audioPlayer,
  currentTime,
  isPlaying,
  activeCueSectionId,
  onSectionClick,
  height = '100%',
  onUnavailable,
  stagePositions = NO_POSITIONS,
  arranging,
  onSeatChange,
  venue,
  selectedSectionId = null,
  sectionVolumes = NO_VOLUMES,
}: Stage3DProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<OrchestraScene | null>(null);
  const labelRefs = useRef(new Map<string, HTMLElement>());
  const [ready, setReady] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [turnedAway, setTurnedAway] = useState(false);
  /** A drag on the stage that turns the conductor's head, once it has moved far enough. */
  const lookRef = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const [looking, setLooking] = useState(false);
  /** The click that ends a look-around is not a downbeat. */
  const swallowClickRef = useRef(false);

  const sections = useMemo(() => mapScoreToSections(score), [score]);
  // Every edit makes a new score object; only a change to the parts themselves (added,
  // removed, renamed, re-instrumented) is worth building the hall again. A new seating isn't.
  const sectionsKey = sections
    .map((s) => [s.id, s.name, s.family, s.instrumentKey, s.color].join('|'))
    .join(';');
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;
  const { t } = useTranslation();
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const activePartIndices = useActivePartIndices(audioPlayer, currentTime);
  // Cached by the player, so a new array only when the performance is rebuilt.
  const trackedNotes = audioPlayer?.getTrackedNotes();
  const bowing = useMemo(() => {
    const plans = new Map<string, BowStroke[]>();
    if (!trackedNotes) return plans;
    for (const sec of sections) {
      const notes = trackedNotes
        .filter((n) => sec.partIndices.includes(n.partIndex))
        .map((n) => ({ startSec: n.startTimeSec, durationSec: n.durationMs / 1000 }));
      plans.set(sec.id, planBowing(notes));
    }
    return plans;
  }, [trackedNotes, sections]);
  const activeSectionIds = useMemo(
    () =>
      new Set(
        sections
          .filter((sec) => sec.partIndices.some((idx) => activePartIndices.has(idx)))
          .map((sec) => sec.id),
      ),
    [sections, activePartIndices],
  );

  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const positionsRef = useRef(stagePositions);
  positionsRef.current = stagePositions;
  const venueRef = useRef(venue);
  venueRef.current = venue;

  // Build the scene for this score; rebuilt only when the parts change.
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    setReady(false);

    loadOrchestraScene()
      .then((OrchestraScene) => {
        if (cancelled) return;
        const scene = new OrchestraScene(canvas, sectionsRef.current, {
          reduceMotion: reduceMotionRef.current,
          stagePositions: positionsRef.current,
          venue: venueRef.current,
          onContextLost: () => unavailableRef.current(),
        });
        sceneRef.current = scene;
        scene.setOnTurnChange(setTurnedAway);
        labelRefs.current.forEach((el, id) => scene.setLabelElement(id, el));
        const resize = () => scene.resize(container.clientWidth, container.clientHeight);
        resize();
        ro = new ResizeObserver(resize);
        ro.observe(container);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) unavailableRef.current();
      });

    return () => {
      cancelled = true;
      ro?.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [sectionsKey]);

  useEffect(() => {
    sceneRef.current?.setActiveSections(activeSectionIds);
  }, [activeSectionIds, ready]);
  useEffect(() => {
    sceneRef.current?.setVenue(venue);
  }, [venue, ready]);
  useEffect(() => {
    sceneRef.current?.setBowing(bowing);
  }, [bowing, ready]);
  useEffect(() => {
    // The score's own cursor lags the audio by the same amount, so eye and ear agree.
    sceneRef.current?.setClock(
      audioPlayer ? () => Math.max(0, audioPlayer.getCurrentTime() - VISUAL_LATENCY_SEC) : null,
    );
  }, [audioPlayer, ready]);
  useEffect(() => {
    sceneRef.current?.setCue(activeCueSectionId ?? null);
  }, [activeCueSectionId, ready]);
  useEffect(() => {
    sceneRef.current?.setSelected(selectedSectionId);
  }, [selectedSectionId, ready]);

  /** A click on a section: if it's waiting for its cue, its players get ready to play. */
  const clickSection = (id: string) => {
    if (id === activeCueSectionId) sceneRef.current?.prepare(id);
    onSectionClick?.(id);
  };
  useEffect(() => {
    sceneRef.current?.setPlaying(isPlaying);
    // The music starting turns the conductor back to the orchestra.
    if (isPlaying) sceneRef.current?.faceOrchestra();
  }, [isPlaying, ready]);
  useEffect(() => {
    sceneRef.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion, ready]);
  useEffect(() => {
    sceneRef.current?.setHover(hoverId);
  }, [hoverId, ready]);
  useEffect(() => {
    sceneRef.current?.setStagePositions(stagePositions);
  }, [stagePositions, ready]);
  useEffect(() => {
    sceneRef.current?.setArranging(arranging);
    if (!arranging) setDraggingId(null);
  }, [arranging, ready]);

  const localPoint = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
  };

  const containerPoint = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  };

  /** Picks a section up, from the stage itself or from its name tag. */
  const startDrag = (e: React.PointerEvent, sectionId?: string) => {
    const scene = sceneRef.current;
    if (!scene || e.button !== 0) return;
    if (!arranging) {
      // Not arranging: a drag looks round the hall instead.
      lookRef.current ??= { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      return;
    }

    const p = containerPoint(e);
    const id = scene.beginDrag(p.x, p.y, sectionId);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    containerRef.current?.setPointerCapture(e.pointerId);
    setDraggingId(id);
  };

  const finishDrag = () => {
    const change = sceneRef.current?.endDrag();
    setDraggingId(null);
    if (change) onSeatChange?.(change);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const p = localPoint(e);

    if (draggingId) {
      scene.dragTo(p.x, p.y);
      return;
    }

    const look = lookRef.current;

    if (look && look.id === e.pointerId) {
      const dx = e.clientX - look.x;
      const dy = e.clientY - look.y;

      if (!look.moved && Math.hypot(dx, dy) > LOOK_THRESHOLD_PX) {
        look.moved = true;
        setLooking(true);
        containerRef.current?.setPointerCapture(e.pointerId);
      }
      if (look.moved) {
        // Dragging across the whole stage turns the head half way round; the hall follows the hand.
        const perPx = Math.PI / Math.max(1, p.w);
        scene.lookBy(-dx * perPx, dy * perPx);
        look.x = e.clientX;
        look.y = e.clientY;
        return;
      }
    }
    scene.setPointer((p.x / p.w) * 2 - 1, (p.y / p.h) * 2 - 1);
    const id = scene.pick(p.x, p.y);
    if (id !== hoverId) setHoverId(id);
  };

  const endLook = () => {
    if (lookRef.current?.moved) swallowClickRef.current = true;
    lookRef.current = null;
    setLooking(false);
  };

  const handleClick = (e: React.MouseEvent) => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (swallowClickRef.current) {
      swallowClickRef.current = false;
      e.stopPropagation();
      return;
    }
    // Arranging is not conducting: no cues, and no downbeats from the stage behind.
    if (arranging) {
      e.stopPropagation();
      return;
    }

    const p = localPoint(e);
    const id = scene.pick(p.x, p.y);

    if (id) {
      // A cue is not a beat: keep the click from reaching the stage's downbeat handler.
      e.stopPropagation();
      clickSection(id);
    }
  };

  const setLabelRef = (sec: OrchestraSection) => (el: HTMLElement | null) => {
    if (el) labelRefs.current.set(sec.id, el);
    else labelRefs.current.delete(sec.id);
    sceneRef.current?.setLabelElement(sec.id, el);
  };

  return (
    <Box
      ref={containerRef}
      onPointerDown={(e) => startDrag(e)}
      onPointerMove={handlePointerMove}
      onPointerUp={() => {
        if (draggingId) finishDrag();
        endLook();
      }}
      onPointerCancel={() => {
        sceneRef.current?.cancelDrag();
        setDraggingId(null);
        endLook();
        swallowClickRef.current = false;
      }}
      onPointerLeave={() => setHoverId(null)}
      onClick={handleClick}
      sx={{
        width: '100%',
        height,
        position: 'relative',
        overflow: 'hidden',
        bgcolor: '#07080d',
        userSelect: 'none',
        cursor:
          draggingId || looking
            ? 'grabbing'
            : hoverId
              ? arranging
                ? 'grab'
                : 'pointer'
              : undefined,
        // Every drag on the stage is ours: arranging seats, or looking round the hall.
        touchAction: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          opacity: ready ? 1 : 0,
          transition: reduceMotion ? 'none' : 'opacity 0.6s ease',
        }}
      />

      {!ready && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <CircularProgress size={28} sx={{ color: '#f59e0b' }} />
        </Box>
      )}

      {/* Section name tags, pinned above each section by the scene every frame. */}
      {sections.map((sec) => {
        const isActive = activeSectionIds.has(sec.id);
        const isCued = activeCueSectionId === sec.id;
        const isHover = hoverId === sec.id;
        const isSelected = selectedSectionId === sec.id;
        const volume = sectionVolumes[sec.id];
        return (
          <Box
            key={sec.id}
            ref={setLabelRef(sec)}
            role="button"
            tabIndex={0}
            aria-label={(arranging
              ? t.maestroMoveSectionAria
              : isCued
                ? t.maestroCueSectionNowAria
                : t.maestroSelectSectionAria
            ).replace('{{section}}', sec.name)}
            aria-pressed={arranging ? undefined : isSelected}
            onPointerDown={(e) => startDrag(e, sec.id)}
            onClick={(e) => {
              e.stopPropagation();
              if (!arranging) clickSection(sec.id);
            }}
            onKeyDown={(e) => {
              if (arranging) {
                const step = e.shiftKey ? 1 : NUDGE;
                const move: Record<string, [number, number]> = {
                  ArrowLeft: [-step, 0],
                  ArrowRight: [step, 0],
                  ArrowUp: [0, step],
                  ArrowDown: [0, -step],
                };
                const delta = move[e.key];
                if (!delta) return;
                // The arrows cue sections on the stage; here they move this one instead.
                e.preventDefault();
                e.stopPropagation();
                const change = sceneRef.current?.nudge(sec.id, delta[0], delta[1]);
                if (change) onSeatChange?.(change);
                return;
              }
              // Space and the arrows already belong to the stage (strike, cue); Enter cues here.
              if (e.key === 'Enter') {
                e.preventDefault();
                clickSection(sec.id);
              }
            }}
            onPointerEnter={() => setHoverId(sec.id)}
            sx={{
              position: 'absolute',
              left: 0,
              top: 0,
              visibility: ready ? undefined : 'hidden',
              zIndex: 3,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0.4,
              cursor: arranging ? (draggingId === sec.id ? 'grabbing' : 'grab') : 'pointer',
              touchAction: arranging ? 'none' : undefined,
              outline: 'none',
              willChange: 'transform',
              '&:focus-visible > .tag': { boxShadow: '0 0 0 2px #38bdf8' },
            }}
          >
            {isCued && (
              <Box
                sx={{
                  bgcolor: '#f59e0b',
                  color: '#000',
                  fontWeight: 900,
                  fontSize: 10,
                  px: 1,
                  py: 0.2,
                  borderRadius: 1,
                  boxShadow: '0 0 12px #f59e0b',
                  animation: 'bounce 0.8s infinite',
                  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                  whiteSpace: 'nowrap',
                }}
              >
                {t.maestroCueBadge}
              </Box>
            )}
            <Box
              className="tag"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.6,
                px: 0.9,
                py: 0.25,
                borderRadius: 99,
                fontSize: 11,
                fontWeight: isActive ? 800 : 600,
                color: isActive || isHover ? '#fff' : '#cbd5e1',
                bgcolor: isActive ? 'rgba(15, 23, 42, 0.85)' : 'rgba(15, 23, 42, 0.55)',
                border: '1px solid',
                borderColor: isSelected
                  ? '#f59e0b'
                  : isActive || isCued
                    ? sec.color
                    : 'rgba(255,255,255,0.14)',
                boxShadow: isSelected
                  ? '0 0 0 1px #f59e0b'
                  : isActive
                    ? `0 0 12px ${sec.color}88`
                    : 'none',
                backdropFilter: 'blur(4px)',
                maxWidth: 130,
                whiteSpace: 'nowrap',
                transition: reduceMotion ? 'none' : 'border-color 0.15s, box-shadow 0.15s',
              }}
            >
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  flexShrink: 0,
                  bgcolor: sec.color,
                  opacity: isActive ? 1 : 0.55,
                }}
              />
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {sec.name}
              </Box>
              {volume !== undefined && volume !== 100 && (
                <Box component="span" sx={{ color: '#fbbf24', fontWeight: 800, flexShrink: 0 }}>
                  {volume}%
                </Box>
              )}
            </Box>
          </Box>
        );
      })}

      {turnedAway && !arranging && (
        <Button
          size="small"
          startIcon={<CenterFocusStrong />}
          onClick={(e) => {
            // Not a downbeat.
            e.stopPropagation();
            sceneRef.current?.faceOrchestra();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          sx={{
            position: 'absolute',
            // Bottom left: the baton has the other corner.
            left: 16,
            bottom: 16,
            zIndex: 4,
            bgcolor: 'rgba(15, 23, 42, 0.85)',
            color: '#e2e8f0',
            border: '1px solid rgba(255,255,255,0.2)',
            textTransform: 'none',
            fontWeight: 700,
            '&:hover': { bgcolor: 'rgba(30, 41, 59, 0.95)' },
          }}
        >
          {t.maestroFaceOrchestra}
        </Button>
      )}
    </Box>
  );
}
