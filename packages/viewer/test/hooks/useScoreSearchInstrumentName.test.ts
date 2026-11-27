import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  PreMeasure,
  Score,
  Staff,
} from '@scorelabs/core';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { PreMeasureLayout } from '../../layouts/PreMeasureLayout';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { StaffLayout } from '../../layouts/StaffLayout';
import { StaffSystemLayout } from '../../layouts/StaffSystemLayout';
import { useScoreSearch } from '../../src/hooks/useScoreSearch';

describe('useScoreSearch - findInstrumentNameAt', () => {
  const quarters = () => [0, 1, 2, 3].map(() => new NoteSet([new Note(Duration.Quarter)]));
  const score = new Score('Title', 'Composer', { fifths: 0 }, [
    new Part('Flute', [new Staff(Clef.Treble, [new Measure([quarters()])])]),
    new Part('Violin', [new Staff(Clef.Treble, [new Measure([quarters()])])]),
  ]);

  const mockPreMeasureLayout: PreMeasureLayout = {
    width: 40,
    preMeasure: new PreMeasure(Clef.Treble),
    x: 0,
  };

  const fluteStaffLayout: StaffLayout = {
    staff: score.parts[0].staves[0],
    staffLineSpacing: 10,
    x: 200,
    y: 150,
    width: 400,
    height: 40,
    preMeasureLayout: mockPreMeasureLayout,
    measureLayouts: [],
    partIndex: 0,
    staffIndex: 0,
    visibleIndex: 0,
    lyricsYOffset: 6.5,
  };

  const violinStaffLayout: StaffLayout = {
    staff: score.parts[1].staves[0],
    staffLineSpacing: 10,
    x: 200,
    y: 280,
    width: 400,
    height: 40,
    preMeasureLayout: mockPreMeasureLayout,
    measureLayouts: [],
    partIndex: 1,
    staffIndex: 0,
    visibleIndex: 1,
    lyricsYOffset: 6.5,
  };

  const mockSystem: StaffSystemLayout = {
    y: 100,
    height: 250,
    staffLayouts: [fluteStaffLayout, violinStaffLayout],
    measureStartIndex: 0,
    measuresInSystem: 1,
  };

  const mockLayout = {
    pages: [
      {
        width: 800,
        height: 1000,
        systemLayouts: [mockSystem],
      },
    ],
  } as unknown as ScoreLayout;

  const layoutConfig = {
    ...DEFAULT_LAYOUT_CONFIG,
    staffLineSpacing: 10,
    partNameDisplay: 'auto' as const,
  };

  it('detects instrument name at correct spatial coordinates', () => {
    const { result } = renderHook(() =>
      useScoreSearch({
        score,
        layout: mockLayout,
        currentPage: 0,
        layoutConfig,
      }),
    );

    // textRightX = 200 - 40 - 5.5 * 10 = 105
    // Flute name is centered around y: 150, x: ~70-105
    const fluteHit = result.current.findInstrumentNameAt(90, 150, 0);
    expect(fluteHit).not.toBeNull();
    expect(fluteHit?.partIndex).toBe(0);

    // Violin name is centered around y: 280, x: ~70-105
    const violinHit = result.current.findInstrumentNameAt(90, 280, 0);
    expect(violinHit).not.toBeNull();
    expect(violinHit?.partIndex).toBe(1);

    // Out of bounds hit
    const miss = result.current.findInstrumentNameAt(500, 150, 0);
    expect(miss).toBeNull();
  });

  it('returns null if chordChart mode', () => {
    const { result } = renderHook(() =>
      useScoreSearch({
        score,
        layout: mockLayout,
        currentPage: 0,
        layoutConfig: {
          ...layoutConfig,
          scoreType: 'chordChart',
        },
      }),
    );

    const hit = result.current.findInstrumentNameAt(90, 150, 0);
    expect(hit).toBeNull();
  });
});
