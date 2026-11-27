import { Box, Typography } from '@mui/material';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';

export interface WaterfallNote {
  midi: number;
  startTime: number; // seconds
  duration: number; // seconds
  partIndex: number;
  staffIndex: number;
}

interface WaterfallCanvasProps {
  notes: WaterfallNote[];
  currentTime: number;
  isPlaying: boolean;
  audioPlayer?: AudioPlayer | null;
  minMidi?: number;
  maxMidi?: number;
  speed?: number; // pixels per second
  height?: number | string;
  showKeyboard?: boolean;
  pressedMidiNotes?: Set<number>;
  ignoreOctaves?: boolean;
  onStatsUpdate?: (stats: { score: number; accuracy: number; total: number; hits: number }) => void;
  hasMidi?: boolean;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export const WaterfallCanvas = forwardRef<HTMLDivElement, WaterfallCanvasProps>(
  (
    {
      notes,
      currentTime,
      isPlaying,
      audioPlayer,
      minMidi = 21,
      maxMidi = 108,
      speed = 120, // Slightly slower default for better readability
      height = '100%',
      showKeyboard = false,
      pressedMidiNotes = new Set(),
      ignoreOctaves = false,
      onStatsUpdate,
      hasMidi = true,
      onScroll,
    },
    ref,
  ) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    useImperativeHandle(ref, () => containerRef.current!);

    const [internalHeight, setInternalHeight] = useState<number>(600);
    const [internalWidth, setInternalWidth] = useState<number>(1000);

    // Scoring state
    const [score, setScore] = useState(0);
    const [combo, setCombo] = useState(0);
    const [accuracy, setAccuracy] = useState(100);
    const processedNotesRef = useRef<Set<string>>(new Set());
    const statsRef = useRef({ total: 0, hits: 0 });

    useEffect(() => {
      if (!hasMidi) return; // Don't report stats when there's no MIDI keyboard
      if (onStatsUpdate) {
        onStatsUpdate({
          score,
          accuracy,
          total: statsRef.current.total,
          hits: statsRef.current.hits,
        });
      }
    }, [score, accuracy, onStatsUpdate, hasMidi]);

    const particlesRef = useRef<Particle[]>([]);

    // Separate sizer ref: an absolutely-positioned element that always reflects
    // the true available area, regardless of the canvas content.
    const sizerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      const sizer = sizerRef.current;
      if (!sizer) return;

      let debounceTimer: ReturnType<typeof setTimeout>;

      const updateSize = () => {
        const h = sizer.clientHeight;
        const w = sizer.clientWidth;
        if (h > 0) setInternalHeight(h);
        if (w > 0) setInternalWidth(w);
      };

      const obs = new ResizeObserver(() => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(updateSize, 16);
      });

      obs.observe(sizer);
      updateSize();

      return () => {
        obs.disconnect();
        clearTimeout(debounceTimer);
      };
    }, [showKeyboard]);

    // Use refs to avoid re-triggering the main rendering effect
    const timeRef = useRef(currentTime);
    const isPlayingRef = useRef(isPlaying);

    useEffect(() => {
      timeRef.current = currentTime;
      isPlayingRef.current = isPlaying;

      // Reset stats if restarting
      if (currentTime < 0.1) {
        setScore(0);
        setCombo(0);
        setAccuracy(100);
        processedNotesRef.current.clear();
        statsRef.current = { total: 0, hits: 0 };
      }
    }, [currentTime, isPlaying]);

    const midiToX = useMemo(() => {
      const map = new Map<number, number>();
      const whiteKeys: number[] = [];

      for (let m = minMidi; m <= maxMidi; m++) {
        if (![1, 3, 6, 8, 10].includes(m % 12)) {
          whiteKeys.push(m);
        }
      }

      const whiteKeyWidth = 40;
      const defaultTotalWidth = whiteKeys.length * whiteKeyWidth;
      const sidePadding = Math.max(16, (internalWidth - defaultTotalWidth) / 2);

      whiteKeys.forEach((midi, idx) => {
        map.set(midi, idx * whiteKeyWidth + sidePadding);
      });

      // Position black keys
      for (let m = minMidi; m <= maxMidi; m++) {
        if ([1, 3, 6, 8, 10].includes(m % 12)) {
          const prevWhite = m - 1;
          const x = (map.get(prevWhite) || 0) + whiteKeyWidth - 12;
          map.set(m, x);
        }
      }
      return map;
    }, [minMidi, maxMidi, internalWidth]);

    const sortedNotes = useMemo(() => {
      return [...notes].sort((a, b) => a.startTime - b.startTime);
    }, [notes]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let animationFrame: number;

      const spawnParticles = (x: number, y: number, color: string) => {
        for (let i = 0; i < 8; i++) {
          particlesRef.current.push({
            x,
            y,
            vx: (Math.random() - 0.5) * 4,
            vy: (Math.random() - 0.5) * 4 - 2,
            life: 1.0,
            color,
          });
        }
      };

      const render = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const actualHeight = canvas.height;

        const t = audioPlayer ? audioPlayer.getCurrentTime() : timeRef.current;

        // Draw background pulse
        if (isPlayingRef.current) {
          const pulse = (Math.sin(Date.now() / 200) + 1) / 2;
          const gradient = ctx.createLinearGradient(0, actualHeight, 0, 0);
          gradient.addColorStop(0, `rgba(30, 41, 59, ${0.4 + pulse * 0.2})`);
          gradient.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = gradient;
          ctx.fillRect(0, 0, canvas.width, actualHeight);
        }

        const lookAhead = 8;
        const lookBehind = 1;
        const contactLineOffset = 12; // 12px safe zone above the edge to ensure visibility over keyboard shadow

        // Binary search to find starting point
        let startIdx = 0;
        let low = 0;
        let high = sortedNotes.length - 1;

        while (low <= high) {
          const mid = Math.floor((low + high) / 2);

          if (sortedNotes[mid].startTime + sortedNotes[mid].duration > t - lookBehind) {
            startIdx = mid;
            high = mid - 1;
          } else {
            low = mid + 1;
          }
        }

        for (let i = startIdx; i < sortedNotes.length; i++) {
          const note = sortedNotes[i];
          if (note.startTime > t + lookAhead) break;

          const x = midiToX.get(note.midi) || 0;
          const width = [1, 3, 6, 8, 10].includes(note.midi % 12) ? 24 : 38;

          const targetY = actualHeight - contactLineOffset;
          const yEnd = targetY - (note.startTime - t) * speed;
          const noteHeight = note.duration * speed;
          const yStart = yEnd - noteHeight;

          if (yStart > actualHeight || yEnd < 0) continue;

          ctx.save();
          const baseColor = note.staffIndex === 0 ? '#34d399' : '#a78bfa';
          const isNoteCurrent = t >= note.startTime && t <= note.startTime + note.duration;
          const isPressed = ignoreOctaves
            ? Array.from(pressedMidiNotes).some((pm) => pm % 12 === note.midi % 12)
            : pressedMidiNotes.has(note.midi);
          const isHit = isNoteCurrent && isPressed;
          const isMissed =
            t > note.startTime + note.duration &&
            !processedNotesRef.current.has(`${note.midi}-${note.startTime}`);

          // Handle scoring once per note
          if (isNoteCurrent && !processedNotesRef.current.has(`${note.midi}-${note.startTime}`)) {
            if (isPressed) {
              processedNotesRef.current.add(`${note.midi}-${note.startTime}`);
              statsRef.current.hits++;
              statsRef.current.total++;
              setScore((prev) => prev + 100 * (combo > 5 ? 2 : 1));
              setCombo((prev) => prev + 1);
              setAccuracy(Math.round((statsRef.current.hits / statsRef.current.total) * 100));
              spawnParticles(x + width / 2, targetY, baseColor);
            } else if (t > note.startTime + 0.1) {
              // Small grace period
              // Still potentially a hit, wait until end of note or miss window
            }
          }

          // Final miss check
          if (
            t > note.startTime + 0.3 &&
            !isPressed &&
            !processedNotesRef.current.has(`${note.midi}-${note.startTime}`)
          ) {
            // If we haven't hit it yet and it's well past start
            // We don't mark as missed until it's completely past the line for better feel
            if (t > note.startTime + note.duration) {
              processedNotesRef.current.add(`${note.midi}-${note.startTime}`);
              statsRef.current.total++;
              setCombo(0);
              setAccuracy(Math.round((statsRef.current.hits / statsRef.current.total) * 100));
            }
          }

          let color = baseColor;
          if (isHit)
            color = '#ec4899'; // Hit glow
          else if (isMissed) color = '#ef4444'; // Red for miss

          ctx.fillStyle = color;
          ctx.globalAlpha = isNoteCurrent ? 1.0 : 0.7;

          if (isNoteCurrent) {
            ctx.shadowBlur = isHit ? 35 : 20;
            ctx.shadowColor = color;
            // Visual "strike" flash at the contact line
            ctx.globalAlpha = 1.0;
            ctx.fillRect(x - 2, targetY - 2, width + 4, 4);
          }

          ctx.beginPath();
          ctx.roundRect(x, yStart, width, Math.max(8, noteHeight), 8);
          ctx.fill();
          ctx.restore();
        }

        // Update and draw particles
        ctx.save();
        for (let i = particlesRef.current.length - 1; i >= 0; i--) {
          const p = particlesRef.current[i];
          p.x += p.vx;
          p.y += p.vy;
          p.life -= 0.02;
          if (p.life <= 0) {
            particlesRef.current.splice(i, 1);
            continue;
          }
          ctx.globalAlpha = p.life;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, 3, 3);
        }
        ctx.restore();

        animationFrame = requestAnimationFrame(render);
      };

      render();
      return () => cancelAnimationFrame(animationFrame);
    }, [
      sortedNotes,
      midiToX,
      speed,
      audioPlayer,
      internalHeight,
      pressedMidiNotes,
      combo,
      ignoreOctaves,
    ]);

    const calculatedCanvasWidth = useMemo(() => {
      let maxKeys = 0;

      for (let m = minMidi; m <= maxMidi; m++) {
        if (![1, 3, 6, 8, 10].includes(m % 12)) maxKeys++;
      }

      const defaultTotalWidth = maxKeys * 40;
      return Math.max(internalWidth, defaultTotalWidth + 32);
    }, [minMidi, maxMidi, internalWidth]);

    return (
      <Box
        ref={containerRef}
        onScroll={onScroll}
        sx={{
          flex: 1,
          width: '100%',
          height: height,
          overflowX: 'auto',
          overflowY: 'hidden',
          bgcolor: '#0f172a',
          // Must be relative so the sizer + canvas can be absolute inside
          position: 'relative',
          '&::-webkit-scrollbar': {
            height: '8px',
          },
          '&::-webkit-scrollbar-track': {
            bgcolor: 'rgba(0,0,0,0.2)',
          },
          '&::-webkit-scrollbar-thumb': {
            bgcolor: 'rgba(255,255,255,0.1)',
            borderRadius: '4px',
          },
        }}
      >
        {/* Invisible sizer: absolutely fills the container so its clientHeight
          reflects the true available height (keyboard already subtracted by
          the flex layout above), without the canvas inflating it. */}
        <div
          ref={sizerRef}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            visibility: 'hidden',
          }}
        />

        {/* Stats UI Overlay — only shown when a MIDI keyboard is connected */}
        {hasMidi && (
          <Box
            sx={{
              position: 'absolute',
              top: 20,
              left: 20,
              zIndex: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
              pointerEvents: 'none',
            }}
          >
            <Typography
              variant="h4"
              sx={{ color: '#fff', fontWeight: 900, textShadow: '0 0 10px rgba(0,0,0,0.5)' }}
            >
              {score.toLocaleString()}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <Typography variant="h6" sx={{ color: '#34d399', fontWeight: 600 }}>
                {accuracy}% Accuracy
              </Typography>
              {combo > 1 && (
                <Box
                  sx={{
                    bgcolor: '#f97316',
                    px: 1,
                    py: 0.5,
                    borderRadius: 1,
                    animation: 'pulse 1s infinite',
                  }}
                >
                  <Typography variant="caption" sx={{ color: '#fff', fontWeight: 900 }}>
                    {combo} COMBO
                  </Typography>
                </Box>
              )}
            </Box>
            <style>
              {`
              @keyframes pulse {
                0% { transform: scale(1); }
                50% { transform: scale(1.1); }
                100% { transform: scale(1); }
              }
            `}
            </style>
          </Box>
        )}

        <canvas
          ref={canvasRef}
          width={calculatedCanvasWidth}
          height={internalHeight}
          style={{
            display: 'block',
            // Absolutely position so the canvas can never push the container
            // taller than the space flexbox allocated for it.
            position: 'absolute',
            top: 0,
            left: 0,
          }}
        />
      </Box>
    );
  },
);
