import { Box, Typography, useMediaQuery } from '@mui/material';
import React, { useEffect, useMemo, useRef } from 'react';

import { AudioPlayer } from '../../../audio/AudioPlayer';
import { Score } from '../../../models';
import { useTranslation } from '../../contexts/LanguageContext';
import { OrchestraSection, mapScoreToSections } from './orchestraMapping';
import { useActivePartIndices } from './useActivePartIndices';

export interface OrchestraStageProps {
  score: Score;
  audioPlayer?: AudioPlayer | null;
  currentTime: number;
  isPlaying: boolean;
  activeCueSectionId?: string | null;
  onSectionClick?: (sectionId: string) => void;
  height?: number | string;
  /** The section picked to change its volume. */
  selectedSectionId?: string | null;
  /** Each section's volume set on the stage, in percent; absent means as written (100). */
  sectionVolumes?: Record<string, number>;
}

interface SoundParticle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

export function OrchestraStageFlat({
  score,
  audioPlayer,
  currentTime,
  isPlaying,
  activeCueSectionId,
  onSectionClick,
  height = '100%',
  selectedSectionId = null,
  sectionVolumes = {},
}: OrchestraStageProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const particlesRef = useRef<SoundParticle[]>([]);
  const nextParticleIdRef = useRef(1);

  // Parts that share a spot on the map (three percussion parts, two flutes) are spread out
  // for display, so their icons and names don't print on top of each other.
  const sections = useMemo(() => spreadForDisplay(mapScoreToSections(score)), [score]);
  const { t } = useTranslation();
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;

  const activePartIndices = useActivePartIndices(audioPlayer, currentTime);

  // Keep refs for stable single-rAF particle loop
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;
  const activePartIndicesRef = useRef(activePartIndices);
  activePartIndicesRef.current = activePartIndices;

  // Lightweight, stable particle simulation (runs at steady 60fps without useEffect churn)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let lastSpawnTime = 0;

    const render = (now: number) => {
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);

      const playing = isPlayingRef.current;
      const curSections = sectionsRef.current;
      const curActive = activePartIndicesRef.current;

      // Throttle particle spawning: at most once every 60ms, max 35 particles.
      // With reduced motion asked for, the sections' glow shows who plays; no particles fly.
      if (
        playing &&
        !reduceMotionRef.current &&
        now - lastSpawnTime > 60 &&
        particlesRef.current.length < 35
      ) {
        lastSpawnTime = now;
        curSections.forEach((sec) => {
          const isActive = sec.partIndices.some((idx) => curActive.has(idx));

          if (isActive && Math.random() < 0.5) {
            const startX = (sec.xPercent / 100) * w;
            const startY = (sec.yPercent / 100) * h;
            const targetX = w * 0.5;
            const targetY = h * 0.95; // Podium position

            const angle =
              Math.atan2(targetY - startY, targetX - startX) + (Math.random() - 0.5) * 0.5;
            const speed = 2 + Math.random() * 2.5;

            particlesRef.current.push({
              id: nextParticleIdRef.current++,
              x: startX,
              y: startY,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              color: sec.color,
              life: 1.0,
              size: 2.5 + Math.random() * 3,
            });
          }
        });
      }

      // Update & draw particles (lightweight: no shadowBlur overhead)
      const remaining: SoundParticle[] = [];

      for (let i = 0; i < particlesRef.current.length; i++) {
        const p = particlesRef.current[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.025;

        if (p.life > 0) {
          remaining.push(p);

          ctx.globalAlpha = p.life * 0.75;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1.0;
      particlesRef.current = remaining;

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  // Handle stage resize
  useEffect(() => {
    const el = containerRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    const handleResize = () => {
      canvas.width = el.clientWidth;
      canvas.height = el.clientHeight;
    };

    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <Box
      ref={containerRef}
      sx={{
        width: '100%',
        height,
        position: 'relative',
        overflow: 'hidden',
        // Concert Hall Luxury Atmosphere: Deep dark wood gradient & stage floodlights
        background: `
          radial-gradient(ellipse at 50% 10%, rgba(245, 158, 11, 0.18) 0%, transparent 60%),
          radial-gradient(circle at 50% 100%, rgba(59, 130, 246, 0.12) 0%, transparent 50%),
          linear-gradient(180deg, #090d16 0%, #111827 50%, #080c14 100%)
        `,
        userSelect: 'none',
      }}
    >
      {/* Concert Hall Acoustic Wall Paneling Background */}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          opacity: 0.15,
          backgroundImage: `repeating-linear-gradient(
            90deg,
            transparent,
            transparent 40px,
            rgba(255,255,255,0.05) 40px,
            rgba(255,255,255,0.05) 42px
          )`,
          pointerEvents: 'none',
        }}
      />

      {/* Semicircular Stage Floor Riser Lines */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          opacity: 0.25,
        }}
      >
        <ellipse
          cx="50%"
          cy="110%"
          rx="48%"
          ry="80%"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2"
        />
        <ellipse
          cx="50%"
          cy="110%"
          rx="38%"
          ry="65%"
          fill="none"
          stroke="#60a5fa"
          strokeWidth="1.5"
        />
        <ellipse
          cx="50%"
          cy="110%"
          rx="26%"
          ry="45%"
          fill="none"
          stroke="#10b981"
          strokeWidth="1"
        />
      </svg>

      {/* Particle Canvas for Soundwaves */}
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />

      {/* Musicians & Instrument Sections */}
      {sections.map((sec) => {
        const isActive = sec.partIndices.some((idx) => activePartIndices.has(idx));
        const isCued = activeCueSectionId === sec.id;
        const isSelected = selectedSectionId === sec.id;
        const volume = sectionVolumes[sec.id];

        return (
          <Box
            key={sec.id}
            role="button"
            tabIndex={0}
            aria-label={(isCued ? t.maestroCueSectionNowAria : t.maestroSelectSectionAria).replace(
              '{{section}}',
              sec.name,
            )}
            aria-pressed={isSelected}
            onClick={(e) => {
              // A cue is not a beat: keep the click from reaching the stage's downbeat handler.
              e.stopPropagation();
              onSectionClick?.(sec.id);
            }}
            onKeyDown={(e) => {
              // Space and the arrows belong to the stage; Enter cues or selects here.
              if (e.key === 'Enter') {
                e.preventDefault();
                onSectionClick?.(sec.id);
              }
            }}
            sx={{
              position: 'absolute',
              left: `${sec.xPercent}%`,
              top: `${sec.yPercent}%`,
              transform: 'translate(-50%, -50%)',
              zIndex: 3,
              cursor: 'pointer',
              textAlign: 'center',
              borderRadius: 2,
              outline: 'none',
              boxShadow: isSelected ? '0 0 0 2px #f59e0b' : 'none',
              transition: 'transform 0.2s ease, filter 0.2s ease',
              '&:hover': {
                transform: 'translate(-50%, -50%) scale(1.12)',
              },
              '&:focus-visible': {
                boxShadow: '0 0 0 2px #38bdf8',
              },
              '@media (prefers-reduced-motion: reduce)': {
                transition: 'none',
                '&:hover': { transform: 'translate(-50%, -50%)' },
              },
            }}
          >
            {/* Spotlight under section */}
            <Box
              sx={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                width: isActive ? 90 : 65,
                height: isActive ? 45 : 30,
                borderRadius: '50%',
                bgcolor: isActive ? sec.color : 'rgba(255,255,255,0.06)',
                opacity: isActive ? 0.45 : 0.2,
                filter: isActive ? 'blur(12px)' : 'blur(4px)',
                transition: 'all 0.2s ease',
                pointerEvents: 'none',
              }}
            />

            {/* Cue Indicator Beacon */}
            {isCued && (
              <Box
                sx={{
                  position: 'absolute',
                  top: -24,
                  left: '50%',
                  transform: 'translateX(-50%)',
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

            {/* Instrument Visual Icon / Graphic */}
            <Box
              sx={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                bgcolor: isActive ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.7)',
                border: '2px solid',
                borderColor: isActive ? sec.color : 'rgba(255,255,255,0.2)',
                boxShadow: isActive
                  ? `0 0 16px ${sec.color}, 0 0 30px ${sec.color}66`
                  : '0 4px 12px rgba(0,0,0,0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                mx: 'auto',
                position: 'relative',
                transform: isActive ? 'scale(1.08)' : 'scale(1)',
                transition: 'all 0.15s ease',
              }}
            >
              <InstrumentGraphic
                iconType={sec.iconType}
                color={isActive ? sec.color : '#94a3b8'}
                active={isActive}
              />
            </Box>

            {/* Section Name Label */}
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                mt: 0.5,
                fontWeight: isActive ? 800 : 600,
                color: isActive ? '#fff' : '#94a3b8',
                fontSize: 11,
                textShadow: '0 2px 4px rgba(0,0,0,0.8)',
                maxWidth: 90,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {sec.name}
              {volume !== undefined && volume !== 100 && ` · ${volume}%`}
            </Typography>
          </Box>
        );
      })}

      {/* Conductor's Podium Rails & Stand at Bottom Edge */}
      <Box
        sx={{
          position: 'absolute',
          bottom: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 140,
          height: 18,
          borderTopLeftRadius: 10,
          borderTopRightRadius: 10,
          bgcolor: '#1e293b',
          border: '1px solid rgba(255,255,255,0.15)',
          boxShadow: '0 -4px 16px rgba(0,0,0,0.6)',
          zIndex: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography
          variant="caption"
          sx={{ fontSize: 9, color: '#94a3b8', letterSpacing: 1.5, fontWeight: 700 }}
        >
          {t.maestroPodium}
        </Typography>
      </Box>
    </Box>
  );
}

/**
 * High-quality vector SVG silhouettes for each orchestral instrument family.
 */
function InstrumentGraphic({
  iconType,
  color,
  active,
}: {
  iconType: OrchestraSection['iconType'];
  color: string;
  active: boolean;
}): React.JSX.Element {
  switch (iconType) {
    case 'violin':
    case 'cello':
    case 'bass':
      return (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
        >
          <path d="M12 2v20M8 7c0-2 2-3 4-3s4 1 4 3c0 2-2 3-2 5 2 1 3 3 3 5 0 2.5-2 4-5 4s-5-1.5-5-4c0-2 1-4 3-5 0-2-2-3-2-5z" />
          <circle cx="10" cy="15" r="0.8" fill={color} />
          <circle cx="14" cy="15" r="0.8" fill={color} />
        </svg>
      );
    case 'flute':
      return (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
        >
          <line x1="3" y1="21" x2="21" y2="3" />
          <circle cx="10" cy="14" r="1" fill={color} />
          <circle cx="13" cy="11" r="1" fill={color} />
          <circle cx="16" cy="8" r="1" fill={color} />
        </svg>
      );
    case 'trumpet':
      return (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
        >
          <path d="M3 14h11l5 4V6l-5 4H3v4z" />
          <line x1="8" y1="10" x2="8" y2="7" />
          <line x1="11" y1="10" x2="11" y2="7" />
          {active && <circle cx="21" cy="12" r="3" stroke={color} strokeDasharray="2 2" />}
        </svg>
      );
    case 'timpani':
      return (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
        >
          <ellipse cx="12" cy="8" rx="8" ry="4" />
          <path d="M4 8c0 5 3.5 10 8 10s8-5 8-10" />
          <line x1="7" y1="18" x2="5" y2="22" />
          <line x1="17" y1="18" x2="19" y2="22" />
        </svg>
      );
    case 'piano':
      return (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
        >
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <line x1="7" y1="5" x2="7" y2="13" />
          <line x1="11" y1="5" x2="11" y2="13" />
          <line x1="15" y1="5" x2="15" y2="13" />
          <line x1="7" y1="13" x2="7" y2="19" />
          <line x1="11" y1="13" x2="11" y2="19" />
          <line x1="15" y1="13" x2="15" y2="19" />
        </svg>
      );
    default:
      return (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v8M8 12h8" />
        </svg>
      );
  }
}

/** Closer than this (in % of the stage) and two icons with their names collide. */
const MIN_GAP_X = 11;
const MIN_GAP_Y = 13;

/** Nudges sections sideways until none overlap, keeping each near its place on the map. */
function spreadForDisplay(sections: OrchestraSection[]): OrchestraSection[] {
  const spots = sections.map((sec) => ({ ...sec }));

  for (let iter = 0; iter < 40; iter++) {
    let moved = false;

    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i];
        const b = spots[j];
        const dx = b.xPercent - a.xPercent;
        if (Math.abs(dx) >= MIN_GAP_X || Math.abs(b.yPercent - a.yPercent) >= MIN_GAP_Y) continue;
        // Same spot: the earlier part goes left, so score order reads left to right.
        const push = (MIN_GAP_X - Math.abs(dx)) / 2 + 0.01;
        const dir = dx === 0 ? 1 : Math.sign(dx);
        a.xPercent -= dir * push;
        b.xPercent += dir * push;
        moved = true;
      }
    }
    for (const s of spots) s.xPercent = Math.min(94, Math.max(6, s.xPercent));
    if (!moved) break;
  }
  return spots;
}
