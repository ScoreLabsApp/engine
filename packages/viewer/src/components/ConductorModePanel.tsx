import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  Close,
  DragIndicator,
  ExpandLess,
  ExpandMore,
  PlayArrow,
  RestartAlt,
  Videocam,
  VideocamOff,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  IconButton,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';

export type ConductorPattern = 'free' | '2' | '3' | '4';
export type ConductorStatus =
  | 'no-hands'
  | 'low-confidence'
  | 'tracking'
  | 'camera-error'
  | 'model-error';

type ConductorPhase = 'intro' | 'starting' | 'loading-model' | 'active' | 'error';
type ConductorErrorKind = 'permission' | 'not-found' | 'in-use' | 'unknown' | 'model';

interface ConductorUpdate {
  bpm: number | null;
  confidence: number;
  status: ConductorStatus;
}

interface ConductorModePanelProps {
  enabled: boolean;
  pattern: ConductorPattern;
  onPatternChange: (pattern: ConductorPattern) => void;
  onUpdate: (update: ConductorUpdate) => void;
  onClose: () => void;
  scoreBpm: number;
  playbackSpeed: number;
  isPlaying: boolean;
  onPlay?: () => void;
}

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-assets/hand_landmarker.task';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';

const MIN_SPEED = 10;
const MAX_SPEED = 200;

const OFFSET_STORAGE_KEY = 'scorelabs_conductor_panel_offset';
const INTRO_STORAGE_KEY = 'scorelabs_conductor_intro_seen';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface PanelOffset {
  x: number;
  y: number;
}

const readStoredOffset = (): PanelOffset => {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const raw = window.localStorage.getItem(OFFSET_STORAGE_KEY);
    if (!raw) return { x: 0, y: 0 };
    const parsed: unknown = JSON.parse(raw);

    if (parsed && typeof parsed === 'object') {
      const candidate = parsed as Record<string, unknown>;

      if (typeof candidate.x === 'number' && typeof candidate.y === 'number') {
        return { x: candidate.x, y: candidate.y };
      }
    }
  } catch {
    // Corrupt or unavailable storage: fall back to the default position.
  }
  return { x: 0, y: 0 };
};

const hasSeenIntro = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(INTRO_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

const markIntroSeen = () => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTRO_STORAGE_KEY, 'true');
  } catch {
    // Storage unavailable: the intro simply shows again next time.
  }
};

const errorKindFor = (err: unknown): ConductorErrorKind => {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'not-found';
  if (name === 'NotReadableError' || name === 'AbortError') return 'in-use';
  return 'unknown';
};

export function ConductorModePanel({
  enabled,
  pattern,
  onPatternChange,
  onUpdate,
  onClose,
  scoreBpm,
  playbackSpeed,
  isPlaying,
  onPlay,
}: ConductorModePanelProps): React.JSX.Element | null {
  const { t } = useTranslation();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);

  const lastHandTimeRef = useRef<number>(0);
  const lastPosRef = useRef<number | null>(null);
  const lastVelRef = useRef<number>(0);
  const lastBeatTimeRef = useRef<number | null>(null);
  const lastPositionsRef = useRef<number[]>([]);
  const ibiHistoryRef = useRef<number[]>([]);
  const bpmEmaRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<ConductorPhase>('intro');
  const [errorKind, setErrorKind] = useState<ConductorErrorKind | null>(null);
  const [status, setStatus] = useState<ConductorStatus>('no-hands');
  const [bpm, setBpm] = useState<number | null>(null);
  const [confidence, setConfidence] = useState<number>(0);
  const [hasStarted, setHasStarted] = useState(false);
  const [runId, setRunId] = useState(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [beatTick, setBeatTick] = useState(0);
  const [beatInBar, setBeatInBar] = useState(0);
  const beatIndexRef = useRef(0);
  const pendingBarResetRef = useRef(false);
  const patternRef = useRef<ConductorPattern>(pattern);

  const [offset, setOffset] = useState<PanelOffset>(readStoredOffset);
  const dragStateRef = useRef<{ pointerX: number; pointerY: number; origin: PanelOffset } | null>(
    null,
  );
  const dragAbortRef = useRef<AbortController | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [viewportTick, setViewportTick] = useState(0);

  const [lastFrameMs, setLastFrameMs] = useState<number | null>(null);
  const [handsDetected, setHandsDetected] = useState(0);
  const [debugVel, setDebugVel] = useState(0);
  const [debugPos, setDebugPos] = useState(0);
  const lastDebugAtRef = useRef(0);
  const debugEnabled = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === 'true';
  }, []);

  const statusRef = useRef<ConductorStatus>('no-hands');
  const confidenceRef = useRef<number>(0);
  const onUpdateRef = useRef(onUpdate);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    confidenceRef.current = confidence;
  }, [confidence]);

  // Held in a ref so a new tempo (which changes `onUpdate`'s identity) never
  // tears down and restarts the camera pipeline below.
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    patternRef.current = pattern;
    beatIndexRef.current = 0;
    setBeatInBar(0);
  }, [pattern]);

  useEffect(() => {
    if (!enabled || !hasStarted) return;

    let cancelled = false;

    const stopStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setIsStreaming(false);
    };

    const startCamera = async (): Promise<boolean> => {
      // Never hold on to a previous stream: leaked tracks keep the camera light on.
      stopStream();
      let stream: MediaStream;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: 640, height: 480 },
          audio: false,
        });
      } catch (err) {
        console.error('Conductor Mode camera error:', err);
        if (cancelled) return false;
        setErrorKind(errorKindFor(err));
        setPhase('error');
        setStatus('camera-error');
        onUpdateRef.current({ bpm: null, confidence: 0, status: 'camera-error' });
        return false;
      }

      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsStreaming(true);
      return true;
    };

    const startLandmarker = async (): Promise<boolean> => {
      if (landmarkerRef.current) return true;
      setPhase('loading-model');
      try {
        const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
        landmarkerRef.current = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL },
          runningMode: 'VIDEO',
          numHands: 2,
        });
        setModelLoaded(true);
        return true;
      } catch (err) {
        console.error('Conductor Mode hand tracking failed to load:', err);
        if (cancelled) return false;
        setErrorKind('model');
        setPhase('error');
        setStatus('model-error');
        onUpdateRef.current({ bpm: null, confidence: 0, status: 'model-error' });
        return false;
      }
    };

    const drawLandmarks = (landmarks: { x: number; y: number }[]) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { videoWidth, videoHeight } = video;
      if (!videoWidth || !videoHeight) return;
      if (canvas.width !== videoWidth || canvas.height !== videoHeight) {
        canvas.width = videoWidth;
        canvas.height = videoHeight;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(59, 130, 246, 0.85)';
      landmarks.forEach((lm) => {
        ctx.beginPath();
        ctx.arc(lm.x * canvas.width, lm.y * canvas.height, 3, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    const registerBeat = () => {
      const beatsPerBar = patternRef.current === 'free' ? 0 : Number(patternRef.current);

      if (beatsPerBar > 0) {
        beatIndexRef.current = pendingBarResetRef.current
          ? 1
          : (beatIndexRef.current % beatsPerBar) + 1;
      } else {
        beatIndexRef.current = 0;
      }
      pendingBarResetRef.current = false;
      setBeatInBar(beatIndexRef.current);
      setBeatTick((tick) => tick + 1);
    };

    const updateBeat = (pos: number, nowMs: number) => {
      const alpha = 0.35;
      const prevPos = lastPosRef.current;
      const smoothPos = prevPos == null ? pos : prevPos * (1 - alpha) + pos * alpha;
      const velocity = prevPos == null ? 0 : smoothPos - prevPos;
      const velAlpha = 0.4;
      const smoothVel = lastVelRef.current * (1 - velAlpha) + velocity * velAlpha;
      const speed = Math.abs(smoothVel);
      const velThreshold = 0.0012;
      const ampThreshold = 0.0025;

      if (debugEnabled) {
        setDebugPos(smoothPos);
        setDebugVel(smoothVel);
      }

      const posBuffer = lastPositionsRef.current;
      posBuffer.push(smoothPos);
      if (posBuffer.length > 3) posBuffer.shift();

      let isExtrema = false;

      if (posBuffer.length === 3) {
        const [p0, p1, p2] = posBuffer;
        const isMin = p1 < p0 && p1 < p2;
        const isMax = p1 > p0 && p1 > p2;
        const ampOk = Math.min(Math.abs(p1 - p0), Math.abs(p2 - p1)) > ampThreshold;
        isExtrema = (isMin || isMax) && ampOk;
      }

      if (isExtrema && speed > velThreshold) {
        if (lastBeatTimeRef.current == null) {
          lastBeatTimeRef.current = nowMs;
          lastPosRef.current = smoothPos;
          lastVelRef.current = smoothVel;
          registerBeat();
          return;
        }

        const delta = nowMs - lastBeatTimeRef.current;

        // If tempo shifts drastically or tracking pauses, re-sync the beat clock.
        if (delta < 120 || delta > 2200) {
          lastBeatTimeRef.current = nowMs;
          ibiHistoryRef.current = [];
          return;
        }
        if (delta > 250 && delta < 2000) {
          lastBeatTimeRef.current = nowMs;
          registerBeat();
          ibiHistoryRef.current.push(delta);
          if (ibiHistoryRef.current.length > 6) {
            ibiHistoryRef.current.shift();
          }

          const sorted = [...ibiHistoryRef.current].sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)];
          const bpmInstant = 60000 / median;
          const prior = bpmEmaRef.current;
          const diffRatio = prior ? Math.abs(bpmInstant - prior) / prior : 0;
          const emaAlpha = diffRatio > 0.15 ? 0.7 : 0.45;
          bpmEmaRef.current =
            bpmEmaRef.current == null
              ? bpmInstant
              : bpmEmaRef.current * (1 - emaAlpha) + bpmInstant * emaAlpha;

          const mean =
            ibiHistoryRef.current.reduce((sum, v) => sum + v, 0) /
            Math.max(1, ibiHistoryRef.current.length);
          const variance =
            ibiHistoryRef.current.reduce((sum, v) => sum + (v - mean) ** 2, 0) /
            Math.max(1, ibiHistoryRef.current.length);
          const std = Math.sqrt(variance);
          const cv = mean > 0 ? std / mean : 1;
          const conf = clamp(1 - cv * 1.6, 0, 1);

          const safeBpm = clamp(bpmEmaRef.current || bpmInstant, 30, 260);
          const nextStatus: ConductorStatus = conf < 0.4 ? 'low-confidence' : 'tracking';
          setBpm(safeBpm);
          setConfidence(conf);
          confidenceRef.current = conf;
          setStatus(nextStatus);
          onUpdateRef.current({ bpm: safeBpm, confidence: conf, status: nextStatus });
        }
      }

      lastPosRef.current = smoothPos;
      lastVelRef.current = smoothVel;
    };

    const loop = () => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (!video || !landmarker) return;
      if (video.readyState < 2) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      const nowMs = performance.now();
      const results = landmarker.detectForVideo(video, nowMs);
      const hands = results.landmarks || [];

      // Debug readouts are throttled: at frame rate they re-render the panel 60x a second.
      if (debugEnabled && nowMs - lastDebugAtRef.current > 250) {
        lastDebugAtRef.current = nowMs;
        setLastFrameMs(nowMs);
        setHandsDetected(hands.length);
      }

      if (hands.length > 0) {
        lastHandTimeRef.current = nowMs;
        drawLandmarks(hands[0]);
        const landmark = hands[0][8] || hands[0][0];

        if (landmark) {
          updateBeat(landmark.y, nowMs);
        }
        if (statusRef.current !== 'tracking' && statusRef.current !== 'low-confidence') {
          setStatus('tracking');
          onUpdateRef.current({
            bpm: bpmEmaRef.current,
            confidence: confidenceRef.current,
            status: 'tracking',
          });
        }
      }

      if (nowMs - lastHandTimeRef.current > 400) {
        if (statusRef.current !== 'no-hands') {
          setStatus('no-hands');
          setConfidence(0);
          confidenceRef.current = 0;
          onUpdateRef.current({ bpm: bpmEmaRef.current, confidence: 0, status: 'no-hands' });
        }
        if (canvasRef.current) {
          const ctx = canvasRef.current.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    const start = async () => {
      setErrorKind(null);
      setPhase('starting');
      const cameraOk = await startCamera();
      if (cancelled || !cameraOk) return;
      const modelOk = await startLandmarker();
      if (cancelled || !modelOk) return;
      setPhase('active');
      rafRef.current = requestAnimationFrame(loop);
    };

    start();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      stopStream();
    };
  }, [enabled, hasStarted, runId, debugEnabled]);

  useEffect(() => {
    if (!enabled) return;
    return () => {
      if (landmarkerRef.current?.close) {
        landmarkerRef.current.close();
      }
      landmarkerRef.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (enabled) return;
    setPhase('intro');
    setErrorKind(null);
    setStatus('no-hands');
    setBpm(null);
    setConfidence(0);
    setHasStarted(false);
    setIsStreaming(false);
    setModelLoaded(false);
    setCollapsed(false);
    setLastFrameMs(null);
    setHandsDetected(0);
    setBeatInBar(0);
    setBeatTick(0);
    beatIndexRef.current = 0;
    pendingBarResetRef.current = false;
    confidenceRef.current = 0;
    lastHandTimeRef.current = 0;
    lastPosRef.current = null;
    lastVelRef.current = 0;
    lastBeatTimeRef.current = null;
    lastPositionsRef.current = [];
    ibiHistoryRef.current = [];
    bpmEmaRef.current = null;
  }, [enabled]);

  // Returning users who already granted camera access skip straight past the intro.
  useEffect(() => {
    if (!enabled || hasStarted || phase !== 'intro') return;
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;

    let cancelled = false;

    const checkPermission = async () => {
      try {
        const permission = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });

        if (!cancelled && permission.state === 'granted' && hasSeenIntro()) {
          setHasStarted(true);
        }
      } catch {
        // Browsers without a queryable camera permission keep the explicit intro.
      }
    };
    checkPermission();

    return () => {
      cancelled = true;
    };
  }, [enabled, hasStarted, phase]);

  const handleStart = useCallback(() => {
    markIntroSeen();
    setErrorKind(null);
    setStatus('no-hands');
    if (hasStarted) {
      setRunId((id) => id + 1);
    } else {
      setHasStarted(true);
    }
  }, [hasStarted]);

  const handleResetBar = useCallback(() => {
    pendingBarResetRef.current = true;
  }, []);

  const offsetRef = useRef(offset);
  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  const handleDragStart = useCallback((event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();

    dragStateRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      origin: offsetRef.current,
    };

    const controller = new AbortController();
    dragAbortRef.current = controller;

    const onMove = (moveEvent: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const maxLeft = Math.max(0, window.innerWidth - 200);
      const maxDown = Math.max(0, window.innerHeight - 140);
      setOffset({
        x: clamp(drag.origin.x + (moveEvent.clientX - drag.pointerX), -maxLeft, 24),
        y: clamp(drag.origin.y + (moveEvent.clientY - drag.pointerY), -8, maxDown),
      });
    };

    const onEnd = () => {
      dragStateRef.current = null;
      controller.abort();
      dragAbortRef.current = null;
      try {
        window.localStorage.setItem(OFFSET_STORAGE_KEY, JSON.stringify(offsetRef.current));
      } catch {
        // Storage unavailable: the position simply resets next session.
      }
    };

    window.addEventListener('pointermove', onMove, { signal: controller.signal });
    window.addEventListener('pointerup', onEnd, { signal: controller.signal });
    window.addEventListener('pointercancel', onEnd, { signal: controller.signal });
  }, []);

  useEffect(() => {
    return () => {
      dragAbortRef.current?.abort();
      dragAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onResize = () => setViewportTick((tick) => tick + 1);
    window.addEventListener('resize', onResize);

    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el) return;

    const margin = 8;
    const rect = el.getBoundingClientRect();
    const fitsVertically = rect.height <= window.innerHeight - margin * 2;
    const fitsHorizontally = rect.width <= window.innerWidth - margin * 2;

    let dx = 0;
    let dy = 0;

    if (fitsVertically && rect.bottom > window.innerHeight - margin) {
      dy = window.innerHeight - margin - rect.bottom;
    }
    if (rect.top + dy < margin) {
      dy = margin - rect.top;
    }
    if (fitsHorizontally && rect.right > window.innerWidth - margin) {
      dx = window.innerWidth - margin - rect.right;
    }
    if (rect.left + dx < margin) {
      dx = margin - rect.left;
    }

    if (dx !== 0 || dy !== 0) {
      setOffset((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
    }
  }, [collapsed, phase, offset, viewportTick]);

  const baseBpm = scoreBpm > 0 ? scoreBpm : 120;
  const rawSpeed = bpm ? Math.round((bpm / baseBpm) * 100) : null;
  const targetSpeed = rawSpeed == null ? null : clamp(rawSpeed, MIN_SPEED, MAX_SPEED);
  const speedClamped = rawSpeed != null && rawSpeed !== targetSpeed;
  const speedPending =
    targetSpeed != null && isPlaying && Math.abs(targetSpeed - playbackSpeed) >= 1;

  const errorMessage = errorKind
    ? errorKind === 'permission'
      ? t.conductorErrorPermission
      : errorKind === 'not-found'
        ? t.conductorErrorNotFound
        : errorKind === 'in-use'
          ? t.conductorErrorInUse
          : errorKind === 'model'
            ? t.conductorErrorModel
            : t.conductorErrorUnknown
    : null;

  const statusLabel =
    phase === 'error'
      ? errorKind === 'model'
        ? t.conductorStatusModelError
        : t.conductorStatusCameraError
      : phase === 'loading-model'
        ? t.conductorStatusLoading
        : status === 'tracking'
          ? t.conductorStatusTracking
          : status === 'low-confidence'
            ? t.conductorStatusLowConfidence
            : t.conductorStatusNoHands;

  const statusColor =
    phase === 'error'
      ? 'error'
      : status === 'tracking'
        ? 'success'
        : status === 'low-confidence'
          ? 'warning'
          : 'default';

  const guidance =
    phase === 'error'
      ? errorMessage
      : phase !== 'active'
        ? t.conductorStartingCamera
        : status === 'no-hands'
          ? t.conductorHintNoHands
          : status === 'low-confidence'
            ? t.conductorHintLowConfidence
            : bpm == null
              ? t.conductorHintWaiting
              : t.conductorHintTracking;

  if (!enabled) return null;

  const header = (
    <Box
      onPointerDown={handleDragStart}
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        cursor: 'grab',
        touchAction: 'none',
        userSelect: 'none',
        '&:active': { cursor: 'grabbing' },
      }}
    >
      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
        <Tooltip title={t.conductorDragHint}>
          <DragIndicator fontSize="small" sx={{ color: 'text.disabled', flexShrink: 0 }} />
        </Tooltip>
        <Typography variant="subtitle2" fontWeight={700} noWrap>
          {t.conductorMode}
        </Typography>
      </Stack>
      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
        {phase !== 'intro' && !collapsed && (
          <Chip size="small" label={statusLabel} color={statusColor} variant="outlined" />
        )}
        {phase !== 'intro' && (
          <Tooltip title={collapsed ? t.conductorExpand : t.conductorCollapse}>
            <IconButton
              size="small"
              onClick={() => setCollapsed((prev) => !prev)}
              sx={{ color: 'text.secondary' }}
              aria-label={collapsed ? t.conductorExpand : t.conductorCollapse}
            >
              {collapsed ? <ExpandMore fontSize="small" /> : <ExpandLess fontSize="small" />}
            </IconButton>
          </Tooltip>
        )}
        <Tooltip title={t.conductorClose}>
          <IconButton
            size="small"
            onClick={onClose}
            sx={{ color: 'text.secondary' }}
            aria-label={t.conductorClose}
          >
            <Close fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
    </Box>
  );

  if (collapsed) {
    return (
      <PaperShell containerRef={shellRef} offset={offset} width={300}>
        {header}
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 1, minWidth: 0 }}>
          <BeatIndicator
            tick={beatTick}
            beatInBar={beatInBar}
            pattern={pattern}
            active={phase === 'active' && status !== 'no-hands'}
          />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="h6" fontWeight={700} lineHeight={1.1}>
              {bpm ? Math.round(bpm) : '--'}
              <Typography
                component="span"
                variant="caption"
                color="text.secondary"
                sx={{ ml: 0.5 }}
              >
                {t.conductorBpmUnit}
              </Typography>
            </Typography>
            <Typography
              variant="caption"
              color={phase === 'error' ? 'error.main' : 'text.secondary'}
              sx={{
                display: 'block',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {guidance}
            </Typography>
          </Box>
        </Stack>
      </PaperShell>
    );
  }

  if (phase === 'intro') {
    return (
      <PaperShell containerRef={shellRef} offset={offset} width={420}>
        {header}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {t.conductorIntroLead}
        </Typography>
        <Stack spacing={1} sx={{ mt: 2 }}>
          {[t.conductorStep1, t.conductorStep2, t.conductorStep3].map((step, index) => (
            <Stack key={step} direction="row" spacing={1.5} alignItems="flex-start">
              <Box
                sx={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  bgcolor: 'action.selected',
                  color: 'text.secondary',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {index + 1}
              </Box>
              <Typography variant="body2">{step}</Typography>
            </Stack>
          ))}
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
          {t.conductorPrivacy}
        </Typography>
        <Button
          variant="contained"
          startIcon={<Videocam />}
          onClick={handleStart}
          sx={{ mt: 2, textTransform: 'none', fontWeight: 700 }}
        >
          {t.conductorEnableCamera}
        </Button>
      </PaperShell>
    );
  }

  return (
    <PaperShell containerRef={shellRef} offset={offset} width={520}>
      {header}

      <Stack direction="row" spacing={2} alignItems="stretch" sx={{ mt: 1.5 }}>
        <Box
          sx={{
            position: 'relative',
            width: 220,
            height: 160,
            borderRadius: 2,
            overflow: 'hidden',
            bgcolor: 'common.black',
            flexShrink: 0,
          }}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: 'scaleX(-1)',
            }}
          />
          <canvas
            ref={canvasRef}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              transform: 'scaleX(-1)',
            }}
          />

          {phase === 'error' && (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                bgcolor: 'rgba(0,0,0,0.72)',
                color: 'white',
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                alignItems: 'center',
                justifyContent: 'center',
                p: 1.5,
                textAlign: 'center',
              }}
            >
              <VideocamOff fontSize="small" />
              <Button variant="contained" size="small" onClick={handleStart}>
                {t.conductorRetryCamera}
              </Button>
            </Box>
          )}

          {(phase === 'starting' || phase === 'loading-model') && (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                bgcolor: 'rgba(0,0,0,0.55)',
                color: 'white',
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                alignItems: 'center',
                justifyContent: 'center',
                p: 1.5,
                textAlign: 'center',
              }}
            >
              <CircularProgress size={22} sx={{ color: 'inherit' }} />
              <Typography variant="caption">
                {phase === 'loading-model' ? t.conductorLoadingModel : t.conductorStartingCamera}
              </Typography>
            </Box>
          )}
        </Box>

        <Box sx={{ flex: 1, minWidth: 180 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={700}>
            {t.conductorLiveBpm}
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.25 }}>
            <Typography variant="h4" fontWeight={700} lineHeight={1.1}>
              {bpm ? Math.round(bpm) : '--'}
            </Typography>
            <BeatIndicator
              tick={beatTick}
              beatInBar={beatInBar}
              pattern={pattern}
              active={phase === 'active' && status !== 'no-hands'}
            />
          </Stack>

          <Typography variant="body2" sx={{ mt: 1 }}>
            {t.conductorScoreTempo}{' '}
            <Box component="span" fontWeight={700}>
              {Math.round(baseBpm)}
            </Box>{' '}
            → {t.conductorPlaybackSpeed}{' '}
            <Box component="span" fontWeight={700}>
              {Math.round(playbackSpeed)}%
            </Box>
          </Typography>

          {speedPending && (
            <Typography variant="caption" color="text.secondary" display="block">
              {t.conductorAppliesNextMeasure}
            </Typography>
          )}
          {speedClamped && (
            <Typography variant="caption" color="warning.main" display="block">
              {t.conductorTempoLimit}
            </Typography>
          )}

          <Box sx={{ mt: 1.25 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                {t.conductorTrackingQuality}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {Math.round(confidence * 100)}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={Math.round(confidence * 100)}
              sx={{ height: 6, borderRadius: 4, mt: 0.5 }}
            />
          </Box>

          <Typography
            variant="body2"
            color={phase === 'error' ? 'error.main' : 'text.primary'}
            sx={{ mt: 1, fontWeight: 600 }}
          >
            {guidance}
          </Typography>

          {!isPlaying && onPlay && phase === 'active' && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<PlayArrow />}
              onClick={onPlay}
              sx={{ mt: 1, textTransform: 'none' }}
            >
              {t.conductorPressPlay}
            </Button>
          )}

          {debugEnabled && (
            <Box sx={{ mt: 1.5, p: 1, borderRadius: 1.5, bgcolor: 'rgba(148,163,184,0.12)' }}>
              <Typography variant="caption" color="text.secondary" display="block">
                Debug: model {modelLoaded ? 'loaded' : 'loading'}, video{' '}
                {isStreaming ? 'streaming' : 'idle'}, hands {handsDetected}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                Debug: last frame {lastFrameMs ? `${Math.round(lastFrameMs)}ms` : '--'}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                Debug: pos {debugPos.toFixed(3)} vel {debugVel.toFixed(4)}
              </Typography>
            </Box>
          )}

          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.5 }}>
            <FormControl size="small" sx={{ flex: 1 }}>
              <InputLabel id="conductor-pattern-label">{t.conductorPattern}</InputLabel>
              <Select
                labelId="conductor-pattern-label"
                label={t.conductorPattern}
                value={pattern}
                onChange={(e) => onPatternChange(e.target.value as ConductorPattern)}
              >
                <MenuItem value="free">{t.conductorPatternFree}</MenuItem>
                <MenuItem value="2">{t.conductorPattern2}</MenuItem>
                <MenuItem value="3">{t.conductorPattern3}</MenuItem>
                <MenuItem value="4">{t.conductorPattern4}</MenuItem>
              </Select>
            </FormControl>
            {pattern !== 'free' && (
              <Tooltip title={t.conductorResetBar}>
                <IconButton
                  size="small"
                  onClick={handleResetBar}
                  aria-label={t.conductorResetBar}
                  sx={{ color: 'text.secondary' }}
                >
                  <RestartAlt fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Box>
      </Stack>
    </PaperShell>
  );
}

interface BeatIndicatorProps {
  tick: number;
  beatInBar: number;
  pattern: ConductorPattern;
  active: boolean;
}

function BeatIndicator({
  tick,
  beatInBar,
  pattern,
  active,
}: BeatIndicatorProps): React.JSX.Element {
  const beatsPerBar = pattern === 'free' ? 1 : Number(pattern);
  const dots = Array.from({ length: beatsPerBar }, (_, index) => index + 1);

  return (
    <Stack direction="row" spacing={0.75} alignItems="center" sx={{ height: 20 }}>
      {dots.map((beat) => {
        const isDownbeat = pattern !== 'free' && beat === 1;
        const highlighted = active && (pattern === 'free' || beatInBar === beat);

        return (
          <Box
            key={`${beat}-${highlighted ? tick : 'idle'}`}
            sx={{
              width: isDownbeat ? 11 : 9,
              height: isDownbeat ? 11 : 9,
              borderRadius: '50%',
              bgcolor: highlighted
                ? isDownbeat
                  ? 'secondary.main'
                  : 'success.main'
                : 'action.disabled',
              animation: highlighted ? 'conductorBeatFlash 420ms ease-out' : 'none',
              '@keyframes conductorBeatFlash': {
                '0%': { transform: 'scale(1)', opacity: 1 },
                '35%': { transform: `scale(${isDownbeat ? 2.1 : 1.8})`, opacity: 0.6 },
                '100%': { transform: 'scale(1)', opacity: 1 },
              },
            }}
          />
        );
      })}
    </Stack>
  );
}

function PaperShell({
  children,
  offset,
  width,
  containerRef,
}: {
  children: React.ReactNode;
  offset: PanelOffset;
  width: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
}): React.JSX.Element {
  return (
    <Box
      ref={containerRef}
      sx={{
        p: 2,
        borderRadius: 3,
        bgcolor: 'background.paper',
        boxShadow: '0 10px 30px rgba(0,0,0,0.12)',
        border: '1px solid',
        borderColor: 'divider',
        width,
        maxWidth: 'calc(100vw - 32px)',
        transform: `translate(${offset.x}px, ${offset.y}px)`,
      }}
    >
      {children}
    </Box>
  );
}
