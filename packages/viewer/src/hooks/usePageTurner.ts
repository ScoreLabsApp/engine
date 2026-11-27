import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  AudioFollowerInput,
  FollowerInputSource,
  FollowerInstrumentProfile,
  FollowerPositionState,
  ScoreFollowerEngine,
  compileScoreForFollower,
} from '../../audio/follower';
import { ScoreLayout } from '../../layouts';
import { Score } from '../../models/Score';
import { ViewMode } from '../../models/types';
import { trackViewerEvent } from '../services/analytics';

export type PageTurnStyle = 'early-flip' | 'half-page';
export type LookaheadSensitivity = 'early' | 'normal' | 'late';

const LOOKAHEAD_QUARTERS: Record<LookaheadSensitivity, number> = {
  early: 8.0, // ~2 bars in 4/4
  normal: 4.0, // ~1 bar in 4/4
  late: 1.5, // ~last beat and a half
};

const MIN_PAGE_TURN_COOLDOWN_MS = 2500;

export function detectFollowerInstrumentProfile(
  score: Score,
  partIndex: number,
): FollowerInstrumentProfile {
  const part = score.parts[partIndex];
  if (!part) return 'generic';

  const text = `${part.name} ${part.instrument?.name ?? ''}`.toLowerCase();

  if (
    text.includes('violin') ||
    text.includes('violí') ||
    text.includes('violín') ||
    text.includes('violine') ||
    text.includes('violon') ||
    text.includes('fiddle')
  ) {
    return 'violin';
  }
  if (
    text.includes('piano') ||
    text.includes('klavier') ||
    text.includes('harpsichord') ||
    text.includes('organ') ||
    text.includes('keyboard') ||
    part.staves.length >= 2
  ) {
    return 'piano';
  }
  return 'generic';
}

export interface UsePageTurnerOptions {
  score: Score;
  layout: ScoreLayout | null;
  viewMode: ViewMode;
  currentPage: number;
  measureToPageMap: Map<number, number>;
  selectedMeasureIndex?: number;
  onPageChange: (page: number) => void;
  onMeasureChange?: (measureIndex: number) => void;
}

export interface UsePageTurnerReturn {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  isActive: boolean;
  selectedPartIndex: number;
  setSelectedPartIndex: (index: number) => void;
  skipRepeats: boolean;
  setSkipRepeats: (skip: boolean) => void;
  hearAccompaniment: boolean;
  setHearAccompaniment: (hear: boolean) => void;
  turnStyle: PageTurnStyle;
  setTurnStyle: (style: PageTurnStyle) => void;
  lookaheadSensitivity: LookaheadSensitivity;
  setLookaheadSensitivity: (sensitivity: LookaheadSensitivity) => void;
  inputSource: FollowerInputSource;
  setInputSource: (source: FollowerInputSource) => void;
  instrumentProfile: FollowerInstrumentProfile;
  followerState: FollowerPositionState | null;
  inputLevel: number;
  micError: string | null;
  halfPageSplitActive: boolean;
  startPageTurner: (startMeasure?: number) => Promise<void>;
  startFromCurrentBar: () => void;
  stopPageTurner: () => void;
  seekToMeasure: (measureIndex: number) => void;
  feedMidiNoteOn: (midi: number, velocity?: number) => void;
  feedMidiNoteOff: (midi: number) => void;
}

export function usePageTurner({
  score,
  layout,
  viewMode,
  currentPage,
  measureToPageMap,
  selectedMeasureIndex,
  onPageChange,
  onMeasureChange,
}: UsePageTurnerOptions): UsePageTurnerReturn {
  const [isOpen, setIsOpen] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [selectedPartIndex, setSelectedPartIndex] = useState(0);
  const [skipRepeats, setSkipRepeatsState] = useState(false);
  const [hearAccompaniment, setHearAccompaniment] = useState(false);
  const [turnStyle, setTurnStyle] = useState<PageTurnStyle>('early-flip');
  const [lookaheadSensitivity, setLookaheadSensitivity] = useState<LookaheadSensitivity>('normal');
  const [inputSource, setInputSource] = useState<FollowerInputSource>('microphone');
  const [followerState, setFollowerState] = useState<FollowerPositionState | null>(null);
  const [inputLevel, setInputLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [halfPageSplitActive, setHalfPageSplitActive] = useState(false);

  const engineRef = useRef<ScoreFollowerEngine | null>(null);
  const audioInputRef = useRef<AudioFollowerInput | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastPageTurnMsRef = useRef<number>(0);
  const lastScrolledSystemKeyRef = useRef<string | null>(null);
  const currentPageRef = useRef<number>(currentPage);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  // Clamp selectedPartIndex if score parts change
  useEffect(() => {
    if (selectedPartIndex >= score.parts.length && score.parts.length > 0) {
      setSelectedPartIndex(0);
    }
  }, [score.parts.length, selectedPartIndex]);

  const instrumentProfile = useMemo(
    () => detectFollowerInstrumentProfile(score, selectedPartIndex),
    [score, selectedPartIndex],
  );

  // Build a map of measureIndex -> { pageIndex, systemIndex, systemCountOnPage }
  const measureLayoutMeta = useMemo(() => {
    const map = new Map<
      number,
      { pageIndex: number; systemIndex: number; systemCountOnPage: number; systemKey: string }
    >();
    if (!layout) return map;

    layout.pages.forEach((page, pageIndex) => {
      const systemCountOnPage = page.systemLayouts.length;
      page.systemLayouts.forEach((system, systemIndex) => {
        const systemKey = `${pageIndex}:${systemIndex}`;

        for (const staff of system.staffLayouts) {
          for (const measure of staff.measureLayouts) {
            if (!map.has(measure.measureIndex)) {
              map.set(measure.measureIndex, {
                pageIndex,
                systemIndex,
                systemCountOnPage,
                systemKey,
              });
            }
          }
        }
      });
    });
    return map;
  }, [layout]);

  const evaluateLookaheadNavigation = useCallback(
    (state: FollowerPositionState, engine: ScoreFollowerEngine) => {
      if (state.status === 'waiting-for-start') {
        return;
      }

      const compiled = engine.getCompiledScore();
      const steps = compiled.steps;
      const curStepIdx = state.stepIndex;
      const curStep = steps[curStepIdx];
      if (!curStep) return;

      const curMeasureIdx = state.measureIndex;
      const curPage = measureToPageMap.get(curMeasureIdx);
      if (curPage === undefined) return;

      const lookaheadQuarters = LOOKAHEAD_QUARTERS[lookaheadSensitivity];
      const nowMs = performance.now();

      if (viewMode === ViewMode.Paginated) {
        const activePage = currentPageRef.current;

        // Find the first upcoming step in the compiled sequence that lies on a different page
        let quartersUntilNextPage = Infinity;
        let nextPageTarget: number | null = null;
        let nextPageFirstMeasure: number | null = null;

        for (let k = curStepIdx + 1; k < steps.length; k++) {
          const stepPage = measureToPageMap.get(steps[k].measureIndex);

          if (stepPage !== undefined && stepPage !== curPage) {
            quartersUntilNextPage =
              steps[k].cumulativeQuarters -
              (curStep.cumulativeQuarters +
                Math.max(0, state.interpolatedQuarters - curStep.onsetQuarters));
            nextPageTarget = stepPage;
            nextPageFirstMeasure = steps[k].measureIndex;
            break;
          }
        }

        if (turnStyle === 'half-page') {
          const meta = measureLayoutMeta.get(curMeasureIdx);
          const isInBottomHalfOfPage =
            meta !== undefined &&
            meta.systemCountOnPage >= 2 &&
            meta.systemIndex >= Math.floor(meta.systemCountOnPage / 2);

          // Show top of Page P+1 while performer is in the bottom half of Page P
          if (
            curPage === activePage &&
            nextPageTarget === activePage + 1 &&
            (isInBottomHalfOfPage || quartersUntilNextPage <= Math.max(lookaheadQuarters, 8.0))
          ) {
            setHalfPageSplitActive(true);
          }

          // Complete the page turn when the performer actually crosses onto the next page
          // (or is within the final 0.75 beat of the page)
          if (
            curPage !== activePage &&
            nowMs - lastPageTurnMsRef.current >= MIN_PAGE_TURN_COOLDOWN_MS
          ) {
            lastPageTurnMsRef.current = nowMs;
            currentPageRef.current = curPage;
            setHalfPageSplitActive(false);
            onPageChange(curPage);
            onMeasureChange?.(curMeasureIdx);
          } else if (
            nextPageTarget !== null &&
            quartersUntilNextPage <= 0.75 &&
            nowMs - lastPageTurnMsRef.current >= MIN_PAGE_TURN_COOLDOWN_MS
          ) {
            lastPageTurnMsRef.current = nowMs;
            currentPageRef.current = nextPageTarget;
            setHalfPageSplitActive(false);
            onPageChange(nextPageTarget);
            if (nextPageFirstMeasure !== null) {
              onMeasureChange?.(nextPageFirstMeasure);
            }
          }
        } else {
          // 'early-flip': flip the full page lookaheadQuarters ahead of the page boundary
          setHalfPageSplitActive(false);
          if (
            nextPageTarget !== null &&
            nextPageTarget !== activePage &&
            quartersUntilNextPage <= lookaheadQuarters &&
            nowMs - lastPageTurnMsRef.current >= MIN_PAGE_TURN_COOLDOWN_MS
          ) {
            lastPageTurnMsRef.current = nowMs;
            currentPageRef.current = nextPageTarget;
            onPageChange(nextPageTarget);
            if (nextPageFirstMeasure !== null) {
              onMeasureChange?.(nextPageFirstMeasure);
            }
          } else if (
            curPage !== activePage &&
            quartersUntilNextPage > lookaheadQuarters &&
            nowMs - lastPageTurnMsRef.current >= MIN_PAGE_TURN_COOLDOWN_MS
          ) {
            lastPageTurnMsRef.current = nowMs;
            currentPageRef.current = curPage;
            onPageChange(curPage);
            onMeasureChange?.(curMeasureIdx);
          }
        }
      } else {
        // Continuous scroll modes (Vertical / Horizontal / Strip):
        // Look ahead along the compiled steps so system changes scroll smoothly ahead of the player.
        setHalfPageSplitActive(false);
        let targetMeasure = curMeasureIdx;

        for (let k = curStepIdx; k < steps.length; k++) {
          const deltaQ = steps[k].cumulativeQuarters - curStep.cumulativeQuarters;
          if (deltaQ > lookaheadQuarters) break;
          targetMeasure = steps[k].measureIndex;
        }

        const meta = measureLayoutMeta.get(targetMeasure);
        const sysKey = meta?.systemKey ?? `m:${targetMeasure}`;

        if (sysKey !== lastScrolledSystemKeyRef.current) {
          lastScrolledSystemKeyRef.current = sysKey;
          onMeasureChange?.(targetMeasure);
        }
      }
    },
    [
      lookaheadSensitivity,
      measureLayoutMeta,
      measureToPageMap,
      onMeasureChange,
      onPageChange,
      turnStyle,
      viewMode,
    ],
  );

  const stopPageTurner = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioInputRef.current) {
      audioInputRef.current.stop();
      audioInputRef.current = null;
    }
    engineRef.current = null;
    setIsActive(false);
    setFollowerState(null);
    setInputLevel(0);
    setHalfPageSplitActive(false);
    lastScrolledSystemKeyRef.current = null;
  }, []);

  const startPageTurner = useCallback(
    async (explicitStartMeasure?: number) => {
      setMicError(null);
      stopPageTurner();

      const startMeasure = explicitStartMeasure ?? selectedMeasureIndex ?? 0;
      const compiled = compileScoreForFollower(score, {
        partIndex: selectedPartIndex,
        skipRepeats,
        hearAccompaniment: score.parts.length > 1 ? hearAccompaniment : false,
        startMeasure,
      });

      const engine = new ScoreFollowerEngine(compiled, {
        instrumentProfile,
      });
      engineRef.current = engine;
      setFollowerState(engine.getState());

      const audioInput = new AudioFollowerInput({
        source: inputSource,
        instrumentProfile,
      });
      audioInputRef.current = audioInput;

      const startResult = await audioInput.start();

      if (!startResult.success) {
        setMicError(startResult.error ?? 'Microphone error');
        audioInput.stop();
        audioInputRef.current = null;
        engineRef.current = null;
        return;
      }

      setIsActive(true);
      setIsOpen(false);

      trackViewerEvent('page_turner_start', {
        instrument: instrumentProfile,
        input_mode: inputSource,
        skip_repeats: skipRepeats,
        hear_accompaniment: score.parts.length > 1 ? hearAccompaniment : false,
        turn_style: turnStyle,
      });

      // Ensure the initial page matches the starting measure
      const startPage = measureToPageMap.get(startMeasure);

      if (startPage !== undefined && startPage !== currentPageRef.current) {
        currentPageRef.current = startPage;
        onPageChange(startPage);
      }

      // Run 30 Hz observation + OLTW alignment loop
      timerRef.current = window.setInterval(() => {
        const activeInput = audioInputRef.current;
        const activeEngine = engineRef.current;
        if (!activeInput || !activeEngine) return;

        const obs = activeInput.readObservationFrame(performance.now() / 1000);
        if (!obs) return;

        setInputLevel(Math.min(1, obs.rms * 14));
        const nextState = activeEngine.stepFrame(obs);
        setFollowerState(nextState);
        evaluateLookaheadNavigation(nextState, activeEngine);
      }, 33);
    },
    [
      evaluateLookaheadNavigation,
      hearAccompaniment,
      inputSource,
      instrumentProfile,
      measureToPageMap,
      onPageChange,
      score,
      selectedMeasureIndex,
      selectedPartIndex,
      skipRepeats,
      stopPageTurner,
      turnStyle,
    ],
  );

  // Live toggle for "Skip repeats" while active: recompile and re-anchor at the current measure
  const setSkipRepeats = useCallback(
    (nextSkip: boolean) => {
      setSkipRepeatsState(nextSkip);
      if (isActive && engineRef.current) {
        const currentMeasure = engineRef.current.getState().measureIndex;
        const recompiled = compileScoreForFollower(score, {
          partIndex: selectedPartIndex,
          skipRepeats: nextSkip,
          hearAccompaniment: score.parts.length > 1 ? hearAccompaniment : false,
          startMeasure: currentMeasure,
        });
        const nextEngine = new ScoreFollowerEngine(recompiled, {
          instrumentProfile,
        });
        engineRef.current = nextEngine;
        setFollowerState(nextEngine.getState());
      }
    },
    [hearAccompaniment, instrumentProfile, isActive, score, selectedPartIndex],
  );

  const startFromCurrentBar = useCallback(() => {
    if (!engineRef.current) return;
    const nextState = engineRef.current.startFromCurrentStep();
    setFollowerState(nextState);
  }, []);

  const seekToMeasure = useCallback((measureIndex: number) => {
    if (!engineRef.current) return;
    engineRef.current.seekToMeasure(measureIndex);
    setFollowerState(engineRef.current.getState());
    setHalfPageSplitActive(false);
  }, []);

  const feedMidiNoteOn = useCallback((midi: number, _velocity = 100) => {
    audioInputRef.current?.onMidiNoteOn(midi);
  }, []);

  const feedMidiNoteOff = useCallback((midi: number) => {
    audioInputRef.current?.onMidiNoteOff(midi);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      audioInputRef.current?.stop();
    };
  }, []);

  return {
    isOpen,
    setIsOpen,
    isActive,
    selectedPartIndex,
    setSelectedPartIndex,
    skipRepeats,
    setSkipRepeats,
    hearAccompaniment,
    setHearAccompaniment,
    turnStyle,
    setTurnStyle,
    lookaheadSensitivity,
    setLookaheadSensitivity,
    inputSource,
    setInputSource,
    instrumentProfile,
    followerState,
    inputLevel,
    micError,
    halfPageSplitActive,
    startPageTurner,
    startFromCurrentBar,
    stopPageTurner,
    seekToMeasure,
    feedMidiNoteOn,
    feedMidiNoteOff,
  };
}
