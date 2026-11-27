// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AudioPlayer } from '../../audio/AudioPlayer';
import { Score, StageLayoutJSON } from '../../models';
import { ConductorStageView } from '../../src/components/Conductor/ConductorStageView';
import { LanguageProvider } from '../../src/contexts/LanguageContext';

// The camera model and the strip score are beside the point here, and neither runs in jsdom.
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  HandLandmarker: { createFromOptions: vi.fn() },
}));
vi.mock('../../src/components/StripScoreView', () => ({ StripScoreView: () => null }));

// jsdom has no WebGL: the stage is 2D unless a test says otherwise, and the 3D scene is a stub.
const webgl = vi.hoisted(() => ({ supported: false }));
/** What the stub scene was asked to do about the conductor turning round. */
const turning = vi.hoisted(() => ({
  looks: [] as [number, number][],
  faced: 0,
  onTurn: null as ((turnedAway: boolean) => void) | null,
}));
vi.mock('../../src/components/Conductor/webgl', () => ({ supportsWebGL: () => webgl.supported }));
vi.mock('../../src/components/Conductor/stage3d/loadScene', () => ({
  loadOrchestraScene: () =>
    Promise.resolve(
      class {
        setActiveSections(): void {}
        setCue(): void {}
        setHover(): void {}
        setSelected(): void {}
        prepare(): void {}
        setPlaying(): void {}
        setBowing(): void {}
        setVenue(): void {}
        setClock(): void {}
        lookBy(yaw: number, pitch: number): void {
          turning.looks.push([yaw, pitch]);
        }

        faceOrchestra(): void {
          turning.faced++;
        }

        setOnTurnChange(fn: ((turnedAway: boolean) => void) | null): void {
          turning.onTurn = fn;
        }

        setReduceMotion(): void {}
        setPointer(): void {}
        setLabelElement(): void {}

        setStagePositions(): void {}

        setArranging(): void {}

        cancelDrag(): void {}

        nudge(): null {
          return null;
        }

        resize(): void {}
        pick(): null {
          return null;
        }

        dispose(): void {}
      },
    ),
}));

HTMLCanvasElement.prototype.getContext = vi.fn(
  () => null,
) as unknown as typeof HTMLCanvasElement.prototype.getContext;

// This environment's localStorage lacks clear(); use a plain map, as the other component tests do.
const storage = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
  },
  writable: true,
});

const CARD_KEYS = ['scorelabs_maestro_card_conduct', 'scorelabs_maestro_card_listen'];

/** Opens the Stage menu: hall, seating, 2D or 3D. */
function openStageMenu(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Stage' }));
}

function makeScore(beats?: number): Score {
  const measure = new Measure([
    [new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))])],
  ]);
  const score = new Score('Stage', '', { fifths: 0 }, [
    new Part('Violin', [new Staff(Clef.Treble, [measure])]),
  ]);
  return beats ? score.setInitialTimeSignature({ beats, beatType: 4 }) : score;
}

function makeAudioPlayer(): AudioPlayer {
  // One 4/4 bar, written at 500 ms a beat; retiming plays it faster or slower, as the real one.
  let speed = 100;
  return {
    getPartSettings: () => new Map(),
    setPartPan: vi.fn(),
    setMasterVolume: vi.fn(),
    getMeasureTimings: () => [
      { measureIndex: 0, startTime: 0, duration: 200 / speed, msPerQuarter: 50000 / speed },
    ],
    getTrackedNotes: () => [],
    getTotalDuration: () => 2,
    seek: vi.fn(),
    setPartVolume: vi.fn(),
    retimePlayback: vi.fn((_score: Score, next: number) => {
      speed = next;
    }),
  } as unknown as AudioPlayer;
}

interface Handlers {
  onPlayPause: Mock<() => void>;
  onClose: Mock<() => void>;
  onPlaybackSpeedChange: Mock<(speed: number) => void>;
}

function renderStage(
  playbackSpeed = 100,
  onStageLayoutChange?: (layout: StageLayoutJSON) => void,
  {
    isPlaying = false,
    audioPlayer = makeAudioPlayer(),
    beats = undefined as number | undefined,
  } = {},
): Handlers & { unmount: () => void } {
  const handlers: Handlers = {
    onPlayPause: vi.fn<() => void>(),
    onClose: vi.fn<() => void>(),
    onPlaybackSpeedChange: vi.fn<(speed: number) => void>(),
  };
  const { unmount } = render(
    <ThemeProvider theme={createTheme()}>
      <LanguageProvider language="en">
        <ConductorStageView
          score={makeScore(beats)}
          audioPlayer={audioPlayer}
          currentTime={0}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          onStageLayoutChange={onStageLayoutChange}
          {...handlers}
        />
      </LanguageProvider>
    </ThemeProvider>,
  );
  return { ...handlers, unmount };
}

describe('Conductor Stage', () => {
  beforeEach(() => {
    localStorage.clear();
    webgl.supported = false;
  });

  describe('with both modes already explained', () => {
    beforeEach(() => {
      CARD_KEYS.forEach((key) => localStorage.setItem(key, 'true'));
    });

    it('starts playback once from the play button in the top bar, without also striking a downbeat', () => {
      const { onPlayPause } = renderStage();
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      // A strike while paused also starts playback, so a bubbled click used to call this twice.
      expect(onPlayPause).toHaveBeenCalledTimes(1);
    });

    it('starts the music after a single strike on the paused stage', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        const { onPlayPause } = renderStage();
        fireEvent.click(screen.getByText('PODIUM'));
        // A lone strike waits a moment in case a count-in follows, then starts as it always did.
        expect(onPlayPause).not.toHaveBeenCalled();
        act(() => vi.advanceTimersByTime(1600));
        expect(onPlayPause).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('tells you how to start before the music plays', () => {
      renderStage();
      expect(
        screen.getByText(
          'Press Space (or tap the stage) on each beat. After 4 beats, the music starts at your tempo.',
        ),
      ).toBeInTheDocument();
    });

    it('counts in as many beats as the first bar has, not always four', () => {
      renderStage(100, undefined, { beats: 5 });
      expect(
        screen.getByText(
          'Press Space (or tap the stage) on each beat. After 5 beats, the music starts at your tempo.',
        ),
      ).toBeInTheDocument();
    });

    it('takes the opening tempo from a bar counted in, then starts on the next beat', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        const { onPlayPause, onPlaybackSpeedChange } = renderStage();
        const stage = screen.getByText('PODIUM');

        // One 4/4 bar at 400 ms a beat; the bar is written at 500 ms a beat.
        for (let beat = 0; beat < 4; beat++) {
          if (beat > 0) act(() => vi.advanceTimersByTime(400));
          fireEvent.click(stage);
        }
        expect(onPlaybackSpeedChange).toHaveBeenLastCalledWith(125);
        expect(onPlayPause).not.toHaveBeenCalled();
        act(() => vi.advanceTimersByTime(400));
        expect(onPlayPause).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('speeds the music up while it plays when the beats come faster', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        const audioPlayer = makeAudioPlayer();
        const { onPlaybackSpeedChange } = renderStage(100, undefined, {
          isPlaying: true,
          audioPlayer,
        });

        // The bar is written at 500 ms a beat; these beats come every 400 ms. The first few are
        // weighed against the written beat, so it takes three to settle on the new tempo.
        // The fake clock starts at 0, which reads as no beat given yet.
        act(() => vi.advanceTimersByTime(1000));
        for (let beat = 0; beat < 4; beat++) {
          if (beat > 0) act(() => vi.advanceTimersByTime(400));
          // Found afresh each time: a change of tempo redraws the stage.
          fireEvent.click(screen.getByText('PODIUM'));
        }
        expect(onPlaybackSpeedChange).toHaveBeenLastCalledWith(125);
        // The setting alone only takes effect on the next play: the performance itself is
        // retimed, from where it is, so the orchestra follows now.
        expect(audioPlayer.retimePlayback).toHaveBeenLastCalledWith(expect.anything(), 125);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the tempo when a beat is left out, as when waiting for the orchestra to come in', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        const audioPlayer = makeAudioPlayer();
        const { onPlaybackSpeedChange } = renderStage(100, undefined, {
          isPlaying: true,
          audioPlayer,
        });

        // At the written 500 ms a beat, with the third beat left out.
        // The fake clock starts at 0, which reads as no beat given yet.
        act(() => vi.advanceTimersByTime(1000));
        for (const gap of [0, 500, 1000, 500, 500]) {
          if (gap) act(() => vi.advanceTimersByTime(gap));
          fireEvent.click(screen.getByText('PODIUM'));
        }
        expect(onPlaybackSpeedChange).not.toHaveBeenCalled();
        expect(audioPlayer.retimePlayback).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps playing when you beat straight on through the count-in', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        const { onPlayPause } = renderStage();
        act(() => vi.advanceTimersByTime(1000));

        // A bar counted in at 500 ms a beat; the music is asked to start on the next beat.
        for (let beat = 0; beat < 4; beat++) {
          if (beat > 0) act(() => vi.advanceTimersByTime(500));
          fireEvent.click(screen.getByText('PODIUM'));
        }
        act(() => vi.advanceTimersByTime(500));
        expect(onPlayPause).toHaveBeenCalledTimes(1);

        // Starting the audio is slow, so the next beats arrive before the stage hears that the
        // music is playing. They must not count in again, and nothing may toggle it off.
        for (let beat = 0; beat < 3; beat++) {
          fireEvent.click(screen.getByText('PODIUM'));
          act(() => vi.advanceTimersByTime(500));
        }
        act(() => vi.advanceTimersByTime(3000));
        expect(onPlayPause).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('picks a section on click or Enter without striking a downbeat', () => {
      const { onPlayPause } = renderStage();
      const section = screen.getByRole('button', { name: /^Pick / });
      fireEvent.click(section);
      fireEvent.keyDown(section, { key: 'Enter' });
      expect(onPlayPause).not.toHaveBeenCalled();
    });

    it('turns a picked section up with W, for the rest of the performance', () => {
      const audioPlayer = makeAudioPlayer();
      const { onClose } = renderStage(100, undefined, { audioPlayer });
      fireEvent.click(screen.getByRole('button', { name: 'Pick Violin to change its volume' }));

      fireEvent.keyDown(window, { key: 'w', code: 'KeyW' });
      fireEvent.keyDown(window, { key: 'w', code: 'KeyW' });
      // The section's own part, not the whole orchestra.
      expect(audioPlayer.setPartVolume).toHaveBeenLastCalledWith(0, 120);
      expect(audioPlayer.setMasterVolume).not.toHaveBeenCalled();
      expect(screen.getByText('120%')).toBeInTheDocument();

      // Esc lets go of the section and keeps its volume; it doesn't leave the stage.
      fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
      expect(onClose).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'Pick Violin to change its volume' }),
      ).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByText('· 120%', { exact: false })).toBeInTheDocument();
    });

    it('exits on Esc when no dialog is open', () => {
      const { onClose } = renderStage();
      fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('explains the camera before the browser asks for it, the first time only', () => {
      renderStage();
      fireEvent.click(screen.getByRole('button', { name: 'Use your hands' }));
      expect(screen.getByText('Conduct with your hands')).toBeInTheDocument();
    });

    it('opens on the 3D stage and remembers a switch to 2D', () => {
      webgl.supported = true;
      const { onPlayPause, unmount } = renderStage();
      // The flat stage draws a PODIUM tag; the 3D one has a real podium instead.
      expect(screen.queryByText('PODIUM')).not.toBeInTheDocument();
      openStageMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Switch to the 2D stage' }));
      expect(screen.getByText('PODIUM')).toBeInTheDocument();
      expect(onPlayPause).not.toHaveBeenCalled();
      unmount();

      renderStage();
      expect(screen.getByText('PODIUM')).toBeInTheDocument();
      openStageMenu();
      expect(screen.getByRole('menuitem', { name: 'Switch to the 3D stage' })).toBeInTheDocument();
    });

    it('offers to arrange the stage only for an editable score on the 3D stage', () => {
      webgl.supported = true;
      const { unmount } = renderStage();
      openStageMenu();
      expect(screen.queryByRole('menuitem', { name: 'Arrange the stage' })).not.toBeInTheDocument();
      unmount();

      renderStage(100, vi.fn());
      openStageMenu();
      expect(screen.getByRole('menuitem', { name: 'Arrange the stage' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Switch to the 2D stage' }));
      openStageMenu();
      expect(screen.queryByRole('menuitem', { name: 'Arrange the stage' })).not.toBeInTheDocument();
    });

    it('stops conducting while arranging, and Esc finishes arranging, not the stage', async () => {
      webgl.supported = true;
      const onStageLayoutChange = vi.fn();
      const { onPlayPause, onClose } = renderStage(100, onStageLayoutChange);
      openStageMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Arrange the stage' }));

      // The tags appear once the 3D scene has loaded.
      const section = await screen.findByRole(
        'button',
        { name: /^Move .* with the arrow keys$/ },
        { timeout: 5000 },
      );
      fireEvent.click(section);
      expect(onPlayPause).not.toHaveBeenCalled();
      // Nothing was moved yet, so there is nothing to reset.
      expect(screen.getByRole('button', { name: 'Reset seating' })).toBeDisabled();

      fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.queryByRole('toolbar', { name: 'Arrange the stage' })).not.toBeInTheDocument();
      expect(onStageLayoutChange).not.toHaveBeenCalled();
    });

    it('moves the concert to another hall and saves it with the score, seats and all', () => {
      webgl.supported = true;
      const onStageLayoutChange = vi.fn();
      renderStage(100, onStageLayoutChange);

      openStageMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: /Palau de la Música Catalana/ }));

      expect(onStageLayoutChange).toHaveBeenCalledWith({ positions: {}, venue: 'palau' });
    });

    it('looks round the hall on a drag across the stage, without striking a downbeat', async () => {
      webgl.supported = true;
      turning.looks = [];
      HTMLElement.prototype.setPointerCapture = vi.fn();
      const { onPlayPause } = renderStage();
      await waitFor(() => expect(turning.onTurn).not.toBeNull());
      const stage = document.querySelector('canvas')!.parentElement!;

      fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 300, clientY: 200 });
      fireEvent.pointerMove(stage, { pointerId: 1, clientX: 340, clientY: 200 });
      fireEvent.pointerMove(stage, { pointerId: 1, clientX: 400, clientY: 210 });
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: 400, clientY: 210 });
      fireEvent.click(stage);

      // Dragging right turns the head left, as if pulling the hall round by hand.
      expect(turning.looks.length).toBeGreaterThan(0);
      expect(turning.looks.every(([yaw]) => yaw < 0)).toBe(true);
      expect(onPlayPause).not.toHaveBeenCalled();
    });

    it('offers a way back to the orchestra once turned away', async () => {
      webgl.supported = true;
      turning.faced = 0;
      const { onPlayPause } = renderStage();
      await waitFor(() => expect(turning.onTurn).not.toBeNull());
      expect(screen.queryByRole('button', { name: 'Face the orchestra' })).not.toBeInTheDocument();

      act(() => turning.onTurn?.(true));
      fireEvent.click(screen.getByRole('button', { name: 'Face the orchestra' }));
      expect(turning.faced).toBe(1);
      expect(onPlayPause).not.toHaveBeenCalled();
    });

    it('offers no Stage menu where 3D cannot run: there is nothing in it to choose', () => {
      renderStage(100, vi.fn());
      expect(screen.queryByRole('button', { name: 'Stage' })).not.toBeInTheDocument();
    });

    it('listens without conducting: no count-in, no baton, the stage ignores taps', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        const { onPlayPause, onPlaybackSpeedChange } = renderStage(80);
        expect(screen.getByTestId('baton')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Listen' }));

        // The score plays at the speed it had before any conducting.
        expect(onPlaybackSpeedChange).toHaveBeenLastCalledWith(80);
        expect(screen.queryByTestId('baton')).not.toBeInTheDocument();
        expect(screen.queryByText(/Press Space \(or tap the stage\)/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('PODIUM'));
        act(() => vi.advanceTimersByTime(2000));
        expect(onPlayPause).not.toHaveBeenCalled();

        // Space plays and pauses; so does the big button in the middle.
        fireEvent.keyDown(window, { key: ' ', code: 'Space' });
        fireEvent.click(screen.getByRole('button', { name: 'Play performance' }));
        expect(onPlayPause).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('explains each mode the first time it is chosen, and again from Help', () => {
    renderStage();
    expect(screen.getByRole('dialog', { name: 'You hold the baton' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start conducting' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Conduct' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    expect(screen.getByRole('dialog', { name: 'You hold the baton' })).toBeInTheDocument();
  });

  it('leaves Esc to the open onboarding dialog instead of closing the stage', () => {
    const { onClose } = renderStage();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('puts the playback speed back as it was when the stage closes', () => {
    const { onPlaybackSpeedChange, unmount } = renderStage(80);
    unmount();
    expect(onPlaybackSpeedChange).toHaveBeenLastCalledWith(80);
  });
});
