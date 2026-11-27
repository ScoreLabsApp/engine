import { Close, Download, Videocam } from '@mui/icons-material';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import React, { useRef, useState } from 'react';
import * as Tone from 'tone';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import { WaterfallNote } from './WaterfallCanvas';

export interface WaterfallExportProps {
  open: boolean;
  onClose: () => void;
  score: Score | null;
  notes: WaterfallNote[];
  audioPlayer: AudioPlayer | null;
}

type ExportFormat = 'reel' | 'landscape';
type RenderMode = '2d' | '3d';

export function WaterfallExport({
  open,
  onClose,
  score,
  notes,
  audioPlayer,
}: WaterfallExportProps) {
  const { t } = useTranslation();
  const [format, setFormat] = useState<ExportFormat>('reel');
  const [renderMode, setRenderMode] = useState<RenderMode>('3d');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const particles = useRef<{ x: number; y: number; s: number; v: number; a: number }[]>([]);

  const initParticles = (width: number, height: number) => {
    particles.current = Array.from({ length: 150 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      s: Math.random() * 2 + 1,
      v: Math.random() * 0.5 + 0.2,
      a: Math.random() * Math.PI * 2,
    }));
  };

  const handleExport = async () => {
    if (!canvasRef.current || !audioPlayer || !score) return;

    setIsExporting(true);
    setProgress(0);
    chunksRef.current = [];

    const width = format === 'reel' ? 1080 : 1920;
    const height = format === 'reel' ? 1920 : 1080;
    const canvas = canvasRef.current;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Prepare Audio
    await audioPlayer.init();
    await audioPlayer.prepare(score);
    const ac = Tone.getContext().rawContext as AudioContext;
    const audioDest = ac.createMediaStreamDestination();

    const bridge = ac.createGain();
    bridge.gain.value = 1.0;
    Tone.getDestination().connect(bridge);
    bridge.connect(audioDest);

    // 2. Prepare Stream
    const videoStream = canvas.captureStream(60);
    const combinedStream = new MediaStream();
    videoStream.getVideoTracks().forEach((track) => combinedStream.addTrack(track));
    audioDest.stream.getAudioTracks().forEach((track) => combinedStream.addTrack(track));

    // 3. Setup Recorder
    const options: MediaRecorderOptions = { mimeType: '' };
    const candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4;codecs="avc1,mp4a.40.2"',
      'video/mp4;codecs=avc1',
      'video/mp4',
    ];

    for (const cand of candidates) {
      if (MediaRecorder.isTypeSupported(cand)) {
        options.mimeType = cand;
        break;
      }
    }

    const recorder = new MediaRecorder(combinedStream, options);
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: options.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const extension = (options.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
      a.download = `${score.title || 'Waterfall'}_Export.${extension}`;
      a.click();
      URL.revokeObjectURL(url);
      setIsExporting(false);
      setProgress(0);
      Tone.getDestination().disconnect(audioDest);
    };

    // 4. Start Playback and Recording
    if (renderMode === '3d') initParticles(width, height);
    recorder.start();
    const totalDuration = await audioPlayer.play(score);

    const sortedNotes = [...notes].sort((a, b) => a.startTime - b.startTime);
    const minMidi = 21;
    const maxMidi = 108;
    const whiteKeys: number[] = [];

    for (let m = minMidi; m <= maxMidi; m++) {
      if (![1, 3, 6, 8, 10].includes(m % 12)) whiteKeys.push(m);
    }

    const whiteKeyWidth = width / whiteKeys.length;
    const midiToXMap = new Map<number, number>();
    whiteKeys.forEach((m, idx) => {
      midiToXMap.set(m, idx * whiteKeyWidth);
    });
    for (let m = minMidi; m <= maxMidi; m++) {
      if ([1, 3, 6, 8, 10].includes(m % 12)) {
        const prevWhite = m - 1;
        const x = (midiToXMap.get(prevWhite) || 0) + whiteKeyWidth * 0.7;
        midiToXMap.set(m, x);
      }
    }

    const renderLoop = () => {
      const currentTime = audioPlayer.getCurrentTime();
      renderWaterfallFrame(
        ctx,
        width,
        height,
        sortedNotes,
        currentTime,
        renderMode,
        midiToXMap,
        whiteKeys,
        whiteKeyWidth,
        score,
        particles.current,
      );

      const prog = Math.min(100, (currentTime / totalDuration) * 100);
      setProgress(prog);

      if (currentTime >= totalDuration) {
        recorder.stop();
        audioPlayer.stop();
        return;
      }

      requestAnimationFrame(renderLoop);
    };

    requestAnimationFrame(renderLoop);
  };

  return (
    <Dialog open={open} onClose={isExporting ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Stack direction="row" alignItems="center" spacing={1}>
          <Videocam color="primary" />
          <Typography variant="h6">{t.waterfallExportTitle}</Typography>
        </Stack>
        {!isExporting && (
          <IconButton
            onClick={onClose}
            sx={{ position: 'absolute', right: 8, top: 8, color: 'grey.500' }}
          >
            <Close />
          </IconButton>
        )}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {t.waterfallExportDesc}
        </Typography>

        {isExporting ? (
          <Box sx={{ py: 4, textAlign: 'center' }}>
            <Box sx={{ position: 'relative', display: 'inline-flex', mb: 2 }}>
              <CircularProgress variant="determinate" value={progress} size={80} thickness={4} />
              <Box
                sx={{
                  top: 0,
                  left: 0,
                  bottom: 0,
                  right: 0,
                  position: 'absolute',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Typography variant="caption" component="div" color="text.secondary">
                  {Math.round(progress)}%
                </Typography>
              </Box>
            </Box>
            <Typography variant="h6">{t.generatingVideo}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t.recordingWait}
            </Typography>
          </Box>
        ) : (
          <Stack spacing={3} sx={{ mt: 1 }}>
            <FormControl fullWidth>
              <InputLabel>{t.videoFormat}</InputLabel>
              <Select
                value={format}
                label={t.videoFormat}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
              >
                <MenuItem value="reel">{t.formatVertical}</MenuItem>
                <MenuItem value="landscape">{t.formatHorizontal}</MenuItem>
              </Select>
            </FormControl>

            <FormControl fullWidth>
              <InputLabel>{t.visualStyle}</InputLabel>
              <Select
                value={renderMode}
                label={t.visualStyle}
                onChange={(e) => setRenderMode(e.target.value as RenderMode)}
              >
                <MenuItem value="3d">{t.style3d}</MenuItem>
                <MenuItem value="2d">{t.style2d}</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={isExporting}>
          {t.cancel}
        </Button>
        <Button
          variant="contained"
          onClick={handleExport}
          disabled={isExporting || !score}
          startIcon={isExporting ? <CircularProgress size={20} /> : <Download />}
        >
          {isExporting ? t.exporting : t.startExport}
        </Button>
      </DialogActions>

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </Dialog>
  );
}

// Pure rendering function outside the component
const renderWaterfallFrame = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sortedNotes: WaterfallNote[],
  t: number,
  mode: RenderMode,
  midiToX: Map<number, number>,
  whiteKeys: number[],
  whiteKeyWidth: number,
  score: Score | null,
  particles: { x: number; y: number; s: number; v: number; a: number }[],
) => {
  // 1. Background
  if (mode === '3d') {
    const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
    bgGradient.addColorStop(0, '#0c111a');
    bgGradient.addColorStop(0.5, '#161d29');
    bgGradient.addColorStop(1, '#0c111a');
    ctx.fillStyle = bgGradient;
  } else {
    ctx.fillStyle = '#0f172a';
  }
  ctx.fillRect(0, 0, width, height);

  // 2. Particles (3D only)
  if (mode === '3d') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    particles.forEach((p) => {
      p.y -= p.v;
      p.x += Math.sin(p.a + t) * 0.2;
      if (p.y < 0) p.y = height;
      const opacity = 0.1 + Math.random() * 0.1;
      ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  const speed = mode === '3d' ? 350 : 300;
  const keyboardHeight = mode === '3d' ? 180 : 150;
  const pianoLidHeight = 220;
  const contactLineY = height - keyboardHeight;
  const minMidi = 21;
  const maxMidi = 108;

  // 3. Draw Piano Lid (3D only)
  if (mode === '3d') {
    const lidGradient = ctx.createLinearGradient(0, contactLineY - pianoLidHeight, 0, contactLineY);
    lidGradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    lidGradient.addColorStop(0.4, 'rgba(5, 10, 20, 0.4)');
    lidGradient.addColorStop(0.9, 'rgba(15, 25, 40, 0.9)');
    lidGradient.addColorStop(1, 'rgba(25, 35, 50, 1)');
    ctx.fillStyle = lidGradient;
    ctx.fillRect(0, contactLineY - pianoLidHeight, width, pianoLidHeight);

    const lidShine = ctx.createLinearGradient(0, contactLineY - 20, 0, contactLineY);
    lidShine.addColorStop(0, 'rgba(255, 255, 255, 0)');
    lidShine.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
    lidShine.addColorStop(1, 'rgba(255, 255, 255, 0.1)');
    ctx.fillStyle = lidShine;
    ctx.fillRect(0, contactLineY - 30, width, 30);
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(0, contactLineY - 1, width, 1);
  }

  // 4. Render Notes
  const lookAhead = 10;
  const lookBehind = 2;
  const activeMidisMap = new Map<number, { staffIndex: number }>();

  // Binary search to find starting note
  let low = 0;
  let high = sortedNotes.length - 1;
  let startIdx = 0;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);

    if (sortedNotes[mid].startTime + sortedNotes[mid].duration > t - lookBehind) {
      startIdx = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  // Pass 1: Reflections & Active Notes
  if (mode === '3d') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = startIdx; i < sortedNotes.length; i++) {
      const note = sortedNotes[i];
      if (note.startTime > t + lookAhead) break;

      const x = midiToX.get(note.midi) || 0;
      const isBlack = [1, 3, 6, 8, 10].includes(note.midi % 12);
      const noteWidth = isBlack ? whiteKeyWidth * 0.6 : whiteKeyWidth * 0.9;
      const xPos = x + (whiteKeyWidth - noteWidth) / 2;

      const yEnd = contactLineY - (note.startTime - t) * speed;

      const isNoteCurrent = t >= note.startTime && t <= note.startTime + note.duration;

      if (isNoteCurrent) {
        activeMidisMap.set(note.midi, { staffIndex: note.staffIndex });
        const contactGlow = ctx.createRadialGradient(
          xPos + noteWidth / 2,
          contactLineY,
          2,
          xPos + noteWidth / 2,
          contactLineY,
          noteWidth * 1.5,
        );
        const color = note.staffIndex === 0 ? '74, 222, 128' : '192, 132, 252';
        contactGlow.addColorStop(0, `rgba(${color}, 0.8)`);
        contactGlow.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = contactGlow;
        ctx.fillRect(xPos - noteWidth, contactLineY - 20, noteWidth * 3, 40);
      }

      if (yEnd < contactLineY) continue;

      const distFromContact = yEnd - contactLineY;

      if (distFromContact < pianoLidHeight) {
        const reflectOpacity = 0.3 * (1 - distFromContact / pianoLidHeight);
        ctx.fillStyle = note.staffIndex === 0 ? '#34d399' : '#a78bfa';
        ctx.globalAlpha = reflectOpacity;
        ctx.beginPath();
        ctx.roundRect(xPos, contactLineY, noteWidth, 40, 4);
        ctx.fill();
      }
    }
    ctx.restore();
  } else {
    for (let i = startIdx; i < sortedNotes.length; i++) {
      const note = sortedNotes[i];
      if (note.startTime > t + lookAhead) break;
      if (t >= note.startTime && t <= note.startTime + note.duration) {
        activeMidisMap.set(note.midi, { staffIndex: note.staffIndex });
      }
    }
  }

  // Pass 2: Draw falling notes
  for (let i = startIdx; i < sortedNotes.length; i++) {
    const note = sortedNotes[i];
    if (note.startTime > t + lookAhead) break;

    const x = midiToX.get(note.midi) || 0;
    const isBlack = [1, 3, 6, 8, 10].includes(note.midi % 12);
    const noteWidth = isBlack ? whiteKeyWidth * 0.6 : whiteKeyWidth * 0.9;
    const xPos = x + (whiteKeyWidth - noteWidth) / 2;

    const yEnd = contactLineY - (note.startTime - t) * speed;
    const noteHeight = note.duration * speed;
    const yStart = yEnd - noteHeight;

    if (yStart > height || yEnd < 0) continue;

    const activeInfo = activeMidisMap.get(note.midi);
    const isNoteCurrent = !!activeInfo;
    const baseColor = note.staffIndex === 0 ? '#4ade80' : '#c084fc';
    const glowColor =
      note.staffIndex === 0 ? 'rgba(74, 222, 128, 0.2)' : 'rgba(192, 132, 252, 0.2)';

    ctx.save();
    if (mode === '3d') {
      if (isNoteCurrent) {
        ctx.shadowBlur = 30;
        ctx.shadowColor = baseColor;
      } else {
        ctx.shadowBlur = 10;
        ctx.shadowColor = glowColor;
      }

      const gradient = ctx.createLinearGradient(xPos, yStart, xPos + noteWidth, yStart);
      gradient.addColorStop(0, note.staffIndex === 0 ? '#16a34a' : '#9333ea');
      gradient.addColorStop(0.3, note.staffIndex === 0 ? '#4ade80' : '#c084fc');
      gradient.addColorStop(0.5, '#fff');
      gradient.addColorStop(0.7, note.staffIndex === 0 ? '#4ade80' : '#c084fc');
      gradient.addColorStop(1, note.staffIndex === 0 ? '#16a34a' : '#9333ea');
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = isNoteCurrent ? '#fff' : baseColor;
      ctx.globalAlpha = isNoteCurrent ? 1.0 : 0.8;
    }

    ctx.beginPath();
    ctx.roundRect(
      xPos,
      yStart,
      noteWidth,
      Math.max(mode === '3d' ? 20 : 10, noteHeight),
      mode === '3d' ? 15 : 6,
    );
    ctx.fill();

    if (mode === '3d') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.fillRect(
        xPos + noteWidth * 0.2,
        yStart + 5,
        noteWidth * 0.1,
        Math.max(10, noteHeight - 10),
      );
    }
    ctx.restore();
  }

  // 5. Draw Keyboard
  ctx.save();
  const keyboardY = height - keyboardHeight;

  if (mode === '3d') {
    const frontGrad = ctx.createLinearGradient(0, keyboardY, 0, height);
    frontGrad.addColorStop(0, '#000');
    frontGrad.addColorStop(0.05, '#1e293b');
    frontGrad.addColorStop(0.1, '#0f172a');
    frontGrad.addColorStop(1, '#000');
    ctx.fillStyle = frontGrad;
    ctx.fillRect(0, keyboardY, width, keyboardHeight);
  } else {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, keyboardY, width, keyboardHeight);
  }

  let whiteKeyGrad: CanvasGradient | null = null;

  if (mode === '3d') {
    whiteKeyGrad = ctx.createLinearGradient(0, keyboardY, 0, height);
    whiteKeyGrad.addColorStop(0, '#f8fafc');
    whiteKeyGrad.addColorStop(0.9, '#cbd5e1');
    whiteKeyGrad.addColorStop(1, '#94a3b8');
  }

  whiteKeys.forEach((m) => {
    const x = midiToX.get(m) || 0;
    const activeInfo = activeMidisMap.get(m);
    const isPlayed = !!activeInfo;
    const playedColor = activeInfo?.staffIndex === 0 ? '#4ade80' : '#c084fc';

    if (mode === '3d') {
      if (isPlayed) {
        const keyGrad = ctx.createLinearGradient(x, keyboardY, x, height);
        keyGrad.addColorStop(0, playedColor);
        keyGrad.addColorStop(0.4, playedColor);
        keyGrad.addColorStop(1, '#fff');
        ctx.fillStyle = keyGrad;
      } else {
        ctx.fillStyle = whiteKeyGrad!;
      }
      ctx.beginPath();
      ctx.roundRect(x + 1, keyboardY, whiteKeyWidth - 2, keyboardHeight - 5, [0, 0, 4, 4]);
      ctx.fill();
    } else {
      ctx.fillStyle = isPlayed ? playedColor : '#fff';
      ctx.fillRect(x + 1, keyboardY, whiteKeyWidth - 2, keyboardHeight);
    }
  });

  const blackKeyWidth = whiteKeyWidth * 0.65;
  const blackKeyHeight = keyboardHeight * (mode === '3d' ? 0.62 : 0.65);

  for (let m = minMidi; m <= maxMidi; m++) {
    if ([1, 3, 6, 8, 10].includes(m % 12)) {
      const x = midiToX.get(m) || 0;
      const activeInfo = activeMidisMap.get(m);
      const isPlayed = !!activeInfo;
      const playedColor = activeInfo?.staffIndex === 0 ? '#16a34a' : '#9333ea';

      if (mode === '3d') {
        const bKeyGrad = ctx.createLinearGradient(x, keyboardY, x, keyboardY + blackKeyHeight);

        if (isPlayed) {
          bKeyGrad.addColorStop(0, playedColor);
          bKeyGrad.addColorStop(1, '#000');
        } else {
          bKeyGrad.addColorStop(0, '#475569');
          bKeyGrad.addColorStop(0.8, '#0f172a');
          bKeyGrad.addColorStop(1, '#000');
        }
        ctx.fillStyle = bKeyGrad;
        ctx.beginPath();
        ctx.roundRect(x, keyboardY, blackKeyWidth, blackKeyHeight, [0, 0, 4, 4]);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(x + 2, keyboardY + 2, blackKeyWidth * 0.3, blackKeyHeight - 10);
      } else {
        ctx.fillStyle = isPlayed ? playedColor : '#000';
        ctx.fillRect(x, keyboardY, blackKeyWidth, blackKeyHeight);
      }
    }
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = `bold ${mode === '3d' ? '54px' : '48px'} Inter, system-ui`;
  ctx.textAlign = 'center';
  if (mode === '3d') {
    ctx.shadowBlur = 10;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
  }
  ctx.fillText(score?.title || 'Waterfall', width / 2, 100);

  ctx.font = '36px Inter, system-ui';
  ctx.globalAlpha = 0.4;
  ctx.textAlign = 'right';
  ctx.fillText('scorelabs.app', width - 60, keyboardY - 30);
  ctx.restore();
};
